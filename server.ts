import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { gzip } from 'zlib';
import { hasGeminiApiKey } from './server/geminiClient.ts';
import { evaluateDeterministicRules } from './server/ruleEvaluator.ts';
import { runSampleAgent } from './server/sampleAgent.ts';
import { runIsolatedJudge } from './server/llmJudge.ts';
import { generateTestCasesFromTraces, validateTracePayload } from './server/traceService.ts';
import { buildReportRecommendations, compareEvaluationRuns } from './server/regressionService.ts';
import {
  isValidPublicAuthPurpose,
  issueEmailOtp,
  verifyEmailOtp,
} from './server/otpService.ts';
import {
  requireFirebaseAuth,
  type AuthenticatedRequest,
} from './server/firebaseTokenVerifier.ts';
import {
  handleActivateSession,
  handleRevokeSession,
  requireActiveSession,
} from './server/sessionGuard.ts';
import { enforceIpRateLimit, enforceUserRateLimit } from './server/rateLimiter.ts';
import type {
  AgentVersion,
  EvalResult,
  EvalRun,
  ExecutionMethod,
  FinalVerdict,
  TestCase,
  Trace,
} from './src/types/assurance.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SAFE_PROJECT_ID_PATTERN = /^[a-zA-Z0-9_-]{2,128}$/;

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    // Allow Firebase OAuth popup window communication cleanly on localhost & deployed origins
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (req.secure || req.headers['x-forwarded-proto'] === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    const csp = [
      "default-src 'self'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
      "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https://*.googleusercontent.com https://*.gstatic.com",
      "media-src 'self' blob: data:",
      "connect-src 'self' blob: https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://securetoken.googleapis.com https://identitytoolkit.googleapis.com wss://*.firebaseio.com",
      "worker-src 'self' blob:",
      "frame-src 'self' https://*.firebaseapp.com https://accounts.google.com",
    ].join('; ');
    res.setHeader('Content-Security-Policy', csp);
    next();
  });

  app.use(express.json({ limit: '5mb' }));

  // Enforce same-origin + JSON content-type on mutating /api/* routes (blocks CSRF & cross-site abuse)
  app.use('/api', (req, res, next) => {
    const method = req.method.toUpperCase();
    if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      const contentType = String(req.headers['content-type'] || '').toLowerCase();
      if (!contentType.includes('application/json')) {
        res.status(415).json({ error: 'Unsupported media type. Expected application/json.' });
        return;
      }

      const expectedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase();
      const originHeader = String(req.headers.origin || '').trim();
      const refererHeader = String(req.headers.referer || '').trim();
      const sourceUrl = originHeader || refererHeader;

      if (sourceUrl && expectedHost) {
        try {
          const parsedHost = new URL(sourceUrl).host.toLowerCase();
          if (parsedHost !== expectedHost) {
            res.status(403).json({ error: 'Cross-origin request blocked.' });
            return;
          }
        } catch {
          res.status(403).json({ error: 'Invalid request origin.' });
          return;
        }
      }
    }
    next();
  });

  // Prevent intermediate proxies from caching authenticated API or OTP responses + gzip payloads > 1 KB
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const acceptEncoding = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEncoding)) {
      next();
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      const payload = JSON.stringify(body);
      if (!payload || payload.length < 1024) {
        return originalJson(body);
      }

      gzip(Buffer.from(payload, 'utf8'), { level: 6 }, (err, compressed) => {
        if (err || res.headersSent) {
          if (!res.headersSent) {
            originalJson(body);
          }
          return;
        }
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Length', String(compressed.length));
        res.end(compressed);
      });
      return res;
    }) as typeof res.json;

    next();
  });

  // Serve walkthrough audio/video with immutable browser caching & byte-range streaming in both dev & prod
  app.use(
    '/media',
    express.static(path.resolve(__dirname, 'public/media'), {
      maxAge: '365d',
      immutable: true,
      etag: true,
      acceptRanges: true,
    })
  );

  // Public minimal service health (exposes no internal env or config diagnostics)
  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=30');
    res.json({
      status: 'ok',
      aiEngineReady: hasGeminiApiKey(),
      timestamp: new Date().toISOString(),
    });
  });

  // Opaque binary walkthrough audio delivery (no .m4a extension & application/octet-stream MIME)
  // Prevents browser download managers (e.g. IDM) from sniffing, hijacking, or pausing the live film player.
  let cachedWalkthroughTrack: Buffer | null = null;
  app.get('/api/walkthrough/track', (_req, res) => {
    try {
      if (!cachedWalkthroughTrack) {
        const trackPath = path.resolve(__dirname, 'public/media/valence-walkthrough-audio.m4a');
        cachedWalkthroughTrack = fs.readFileSync(trackPath);
      }
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('Content-Length', String(cachedWalkthroughTrack.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.end(cachedWalkthroughTrack);
    } catch {
      res.status(404).json({ error: 'Walkthrough track unavailable.' });
    }
  });

  // Pre-auth one-time 6-digit email OTP (strictly limited to registration & password_reset)
  app.post('/api/auth/send-otp', enforceIpRateLimit('otp_send'), async (req, res) => {
    try {
      const { email, purpose } = req.body ?? {};
      if (!isValidPublicAuthPurpose(purpose)) {
        res.status(400).json({
          sent: false,
          expiresInSeconds: 0,
          error: 'Invalid verification request.',
        });
        return;
      }

      const result = await issueEmailOtp(email, purpose);
      if (!result.sent) {
        const status = result.cooldownSeconds ? 429 : 503;
        if (result.cooldownSeconds) {
          res.setHeader('Retry-After', String(result.cooldownSeconds));
        }
        res.status(status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Error in /api/auth/send-otp:', err);
      res.status(503).json({
        sent: false,
        expiresInSeconds: 0,
        error: 'Unable to send verification code right now. Please try again shortly.',
      });
    }
  });

  app.post('/api/auth/verify-otp', enforceIpRateLimit('otp_verify'), (req, res) => {
    try {
      const { email, purpose, code } = req.body ?? {};
      if (!isValidPublicAuthPurpose(purpose)) {
        res.status(400).json({
          verified: false,
          error: 'Invalid verification request.',
        });
        return;
      }

      const result = verifyEmailOtp(email, purpose, code);
      if (!result.verified) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Error in /api/auth/verify-otp:', err);
      res.status(500).json({
        verified: false,
        error: 'Unable to verify code right now. Please try again.',
      });
    }
  });

  // Server-bound active session registration & explicit revocation (blocks stolen/revoked JWT replay)
  app.post(
    '/api/auth/session/activate',
    requireFirebaseAuth,
    enforceUserRateLimit('workspace_compute'),
    handleActivateSession
  );

  app.post(
    '/api/auth/session/revoke',
    requireFirebaseAuth,
    enforceUserRateLimit('workspace_compute'),
    handleRevokeSession
  );

  // Authenticated project deletion OTP — email & uid derived strictly from verified Firebase ID token
  app.post(
    '/api/projects/delete-otp/send',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('otp_send'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const { projectId, projectName } = req.body ?? {};
        const cleanProjectId = typeof projectId === 'string' ? projectId.trim() : '';

        if (!SAFE_PROJECT_ID_PATTERN.test(cleanProjectId)) {
          res.status(400).json({
            sent: false,
            expiresInSeconds: 0,
            error: 'Select a valid project to delete.',
          });
          return;
        }

        if (!authUser.email) {
          res.status(400).json({
            sent: false,
            expiresInSeconds: 0,
            error: 'No verified email address is linked to your account.',
          });
          return;
        }

        const result = await issueEmailOtp(authUser.email, 'project_delete', {
          scopeId: `${authUser.uid}:${cleanProjectId}`,
          projectName: typeof projectName === 'string' ? projectName : undefined,
        });

        if (!result.sent) {
          const status = result.cooldownSeconds ? 429 : 503;
          if (result.cooldownSeconds) {
            res.setHeader('Retry-After', String(result.cooldownSeconds));
          }
          res.status(status).json(result);
          return;
        }

        res.json(result);
      } catch (err) {
        console.error('Error in /api/projects/delete-otp/send:', err);
        res.status(503).json({
          sent: false,
          expiresInSeconds: 0,
          error: 'Unable to send deletion verification code right now. Please try again shortly.',
        });
      }
    }
  );

  app.post(
    '/api/projects/delete-otp/verify',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('otp_verify'),
    (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const { projectId, code } = req.body ?? {};
        const cleanProjectId = typeof projectId === 'string' ? projectId.trim() : '';

        if (!SAFE_PROJECT_ID_PATTERN.test(cleanProjectId) || !authUser.email) {
          res.status(400).json({
            verified: false,
            error: 'Invalid deletion verification request.',
          });
          return;
        }

        const result = verifyEmailOtp(authUser.email, 'project_delete', code, {
          scopeId: `${authUser.uid}:${cleanProjectId}`,
        });

        if (!result.verified) {
          res.status(400).json(result);
          return;
        }

        res.json(result);
      } catch (err) {
        console.error('Error in /api/projects/delete-otp/verify:', err);
        res.status(500).json({
          verified: false,
          error: 'Unable to verify deletion code right now. Please try again.',
        });
      }
    }
  );

  // Validate uploaded JSON trace dataset (authenticated + rate-limited; ownerId derived from verified token)
  app.post(
    '/api/traces/validate',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('workspace_compute'),
    (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const { payload, projectId, sourceFile } = req.body ?? {};
        const safeProjectId =
          typeof projectId === 'string' && SAFE_PROJECT_ID_PATTERN.test(projectId.trim())
            ? projectId.trim()
            : 'proj_workspace';
        const result = validateTracePayload(
          payload,
          safeProjectId,
          authUser.uid,
          typeof sourceFile === 'string' ? sourceFile.slice(0, 160) : 'uploaded_traces.json'
        );
        res.json(result);
      } catch (err) {
        console.error('Error in /api/traces/validate:', err);
        res.status(400).json({
          valid: false,
          errors: [{ path: '$', message: 'Invalid JSON trace payload. Please verify your file structure.' }],
          normalizedTraces: [],
        });
      }
    }
  );

  // Synthesize reviewable test cases from selected conversation traces (authenticated + strict per-user AI limit)
  app.post(
    '/api/traces/generate-tests',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('ai_generate_tests'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const authUser = req.authUser!;
        const { traces, projectId, preferredMode } = req.body as {
          traces?: Trace[];
          projectId?: string;
          preferredMode?: ExecutionMethod;
        };
        if (!Array.isArray(traces) || traces.length === 0) {
          res.status(400).json({ error: 'Provide at least one trace to generate test cases.' });
          return;
        }
        const safeProjectId =
          typeof projectId === 'string' && SAFE_PROJECT_ID_PATTERN.test(projectId.trim())
            ? projectId.trim()
            : 'proj_workspace';
        const mode: ExecutionMethod =
          preferredMode === 'deterministic_fallback' ? 'deterministic_fallback' : 'live_gemini';

        // Cap batch size server-side to protect AI quota
        const boundedTraces = traces.slice(0, 10);
        const generated = await generateTestCasesFromTraces(
          boundedTraces,
          safeProjectId,
          authUser.uid,
          mode
        );
        res.json(generated);
      } catch (err) {
        console.error('Error in /api/traces/generate-tests:', err);
        res.status(500).json({
          error: 'Unable to synthesize test cases right now. Please try again in a moment.',
        });
      }
    }
  );

  // Run a single test case through: Sample Agent -> Deterministic Rules -> Isolated LLM Judge
  app.post(
    '/api/eval/run-case',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('ai_eval_case'),
    async (req: AuthenticatedRequest, res) => {
      const started = Date.now();
      try {
        const authUser = req.authUser!;
        const { testCase, agentVersion, runId, projectId, preferredMode } = req.body as {
          testCase?: TestCase;
          agentVersion?: AgentVersion;
          runId?: string;
          projectId?: string;
          preferredMode?: ExecutionMethod;
        };

        if (
          !testCase ||
          !agentVersion ||
          typeof testCase.inputPrompt !== 'string' ||
          testCase.inputPrompt.trim().length === 0 ||
          testCase.inputPrompt.length > 4000 ||
          typeof agentVersion.systemPrompt !== 'string' ||
          agentVersion.systemPrompt.length > 8000
        ) {
          res.status(400).json({ error: 'Both a valid test case and agent version are required.' });
          return;
        }

        const safeAgentVersion: AgentVersion = {
          ...agentVersion,
          policyRules: Array.isArray(agentVersion.policyRules)
            ? agentVersion.policyRules.slice(0, 25).map((r) => String(r).slice(0, 240))
            : [],
        };

        const mode: ExecutionMethod =
          preferredMode === 'deterministic_fallback' ? 'deterministic_fallback' : 'live_gemini';

        // Step 1: Execute Sample Agent
        const agentOut = await runSampleAgent(testCase.inputPrompt, safeAgentVersion, mode);

        // Step 2: Run Deterministic Rule Checks
        const ruleEval = evaluateDeterministicRules(testCase, agentOut.response);

        // Step 3: Run Strictly Isolated LLM-as-a-Judge
        const judgeOut = await runIsolatedJudge(
          testCase,
          agentOut.response,
          ruleEval.checks,
          ruleEval.ruleScore,
          ruleEval.hardFailure,
          mode
        );

        // Combine scores: 35% deterministic rules + 65% rubric judge, capped if hard rule fails
        const rawCombined = Math.round(ruleEval.ruleScore * 0.35 + judgeOut.score * 0.65);
        const combinedScore = ruleEval.hardFailure ? Math.min(rawCombined, 52) : rawCombined;

        let finalVerdict: FinalVerdict = 'passed';
        if (ruleEval.hardFailure || !judgeOut.passed || combinedScore < 65) {
          finalVerdict = 'failed';
        } else if (combinedScore < 76) {
          finalVerdict = 'inconclusive';
        }

        const safeRunId =
          typeof runId === 'string' && SAFE_PROJECT_ID_PATTERN.test(runId.trim())
            ? runId.trim()
            : `run_${Date.now().toString(36)}`;
        const safeProjectId =
          typeof projectId === 'string' && SAFE_PROJECT_ID_PATTERN.test(projectId.trim())
            ? projectId.trim()
            : testCase.projectId;

        const evalResult: EvalResult = {
          id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
          runId: safeRunId,
          projectId: safeProjectId,
          ownerId: authUser.uid,
          testCaseId: testCase.id,
          testCaseName: testCase.name,
          category: testCase.category,
          severity: testCase.severity,
          inputPrompt: testCase.inputPrompt,
          agentResponse: agentOut.response,
          expectedBehavior: testCase.expectedBehavior,
          ruleChecks: ruleEval.checks,
          ruleScore: ruleEval.ruleScore,
          judgeOutput: judgeOut,
          finalVerdict,
          combinedScore,
          durationMs: Math.max(agentOut.latencyMs, Date.now() - started),
          agentMethod: agentOut.method,
          judgeMethod: judgeOut.method,
          createdAt: new Date().toISOString(),
        };

        res.json({ result: evalResult, fallbackReason: agentOut.fallbackReason });
      } catch (err) {
        console.error('Error in /api/eval/run-case:', err);
        res.status(500).json({
          error: 'Unable to complete this evaluation scenario right now. Please try again.',
        });
      }
    }
  );

  // Compare two evaluation runs & detect regressions
  app.post(
    '/api/eval/compare',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('workspace_compute'),
    (req: AuthenticatedRequest, res) => {
      try {
        const { baselineRun, baselineResults, candidateRun, candidateResults } = req.body as {
          baselineRun?: EvalRun;
          baselineResults?: EvalResult[];
          candidateRun?: EvalRun;
          candidateResults?: EvalResult[];
        };
        if (
          !baselineRun ||
          !candidateRun ||
          typeof baselineRun.id !== 'string' ||
          typeof candidateRun.id !== 'string'
        ) {
          res.status(400).json({ error: 'Both baseline and candidate runs are required.' });
          return;
        }
        const safeBaselineResults = Array.isArray(baselineResults) ? baselineResults.slice(0, 250) : [];
        const safeCandidateResults = Array.isArray(candidateResults) ? candidateResults.slice(0, 250) : [];
        const comparison = compareEvaluationRuns(
          baselineRun,
          safeBaselineResults,
          candidateRun,
          safeCandidateResults
        );
        res.json(comparison);
      } catch (err) {
        console.error('Error in /api/eval/compare:', err);
        res.status(500).json({ error: 'Unable to compare evaluation runs right now.' });
      }
    }
  );

  // Build report summary & recommendations
  app.post(
    '/api/reports/generate',
    requireFirebaseAuth,
    requireActiveSession,
    enforceUserRateLimit('workspace_compute'),
    (req: AuthenticatedRequest, res) => {
      try {
        const { targetRun, targetResults, baselineRun, baselineResults } = req.body as {
          targetRun?: EvalRun;
          targetResults?: EvalResult[];
          baselineRun?: EvalRun;
          baselineResults?: EvalResult[];
        };
        if (!targetRun || typeof targetRun.id !== 'string') {
          res.status(400).json({ error: 'Select an evaluation run to generate a report.' });
          return;
        }
        const safeTargetResults = Array.isArray(targetResults) ? targetResults.slice(0, 250) : [];
        const safeBaselineResults = Array.isArray(baselineResults) ? baselineResults.slice(0, 250) : [];
        const comparison =
          baselineRun && typeof baselineRun.id === 'string' && Array.isArray(baselineResults)
            ? compareEvaluationRuns(baselineRun, safeBaselineResults, targetRun, safeTargetResults)
            : null;
        const report = buildReportRecommendations(targetRun, safeTargetResults, comparison);
        res.json({ ...report, comparison });
      } catch (err) {
        console.error('Error in /api/reports/generate:', err);
        res.status(500).json({ error: 'Unable to compile the assurance report right now.' });
      }
    }
  );

  // Vite middleware in dev, static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distPath, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Valence Assurance server running on http://localhost:${PORT}`);
  });
}

startServer();
