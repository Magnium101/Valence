import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { hasGeminiApiKey } from './server/geminiClient.ts';
import { evaluateDeterministicRules } from './server/ruleEvaluator.ts';
import { runSampleAgent } from './server/sampleAgent.ts';
import { runIsolatedJudge } from './server/llmJudge.ts';
import { generateTestCasesFromTraces, validateTracePayload } from './server/traceService.ts';
import { buildReportRecommendations, compareEvaluationRuns } from './server/regressionService.ts';
import { hasSmtpConfig, issueEmailOtp, verifyEmailOtp } from './server/otpService.ts';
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

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '5mb' }));

  // Health & engine configuration status
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      geminiConfigured: hasGeminiApiKey(),
      smtpConfigured: hasSmtpConfig(),
      defaultModel: 'gemini-4-hydrogen',
      timestamp: new Date().toISOString(),
    });
  });

  // One-time 6-digit email OTP for registration and password reset only
  app.post('/api/auth/send-otp', async (req, res) => {
    try {
      const { email, purpose } = req.body ?? {};
      const result = await issueEmailOtp(email, purpose);
      if (!result.sent) {
        const status = result.cooldownSeconds ? 429 : 400;
        res.status(status).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        sent: false,
        delivery: 'local_preview',
        expiresInSeconds: 0,
        error: err instanceof Error ? err.message : 'Unable to send verification code.',
      });
    }
  });

  app.post('/api/auth/verify-otp', (req, res) => {
    try {
      const { email, purpose, code } = req.body ?? {};
      const result = verifyEmailOtp(email, purpose, code);
      if (!result.verified) {
        res.status(400).json(result);
        return;
      }
      res.json(result);
    } catch (err) {
      res.status(500).json({
        verified: false,
        error: err instanceof Error ? err.message : 'Verification failed.',
      });
    }
  });

  // Validate uploaded JSON trace dataset
  app.post('/api/traces/validate', (req, res) => {
    try {
      const { payload, projectId, ownerId, sourceFile } = req.body ?? {};
      const result = validateTracePayload(
        payload,
        String(projectId || 'proj_support'),
        String(ownerId || 'local_demo'),
        String(sourceFile || 'uploaded_traces.json')
      );
      res.json(result);
    } catch (err) {
      res.status(400).json({
        valid: false,
        errors: [{ path: '$', message: err instanceof Error ? err.message : 'Invalid JSON payload' }],
        normalizedTraces: [],
      });
    }
  });

  // Synthesize reviewable test cases from selected conversation traces
  app.post('/api/traces/generate-tests', async (req, res) => {
    try {
      const { traces, projectId, ownerId, preferredMode } = req.body as {
        traces: Trace[];
        projectId: string;
        ownerId: string;
        preferredMode?: ExecutionMethod;
      };
      if (!Array.isArray(traces) || traces.length === 0) {
        res.status(400).json({ error: 'Provide at least one trace to generate test cases.' });
        return;
      }
      const mode: ExecutionMethod =
        preferredMode === 'deterministic_fallback' ? 'deterministic_fallback' : 'live_gemini';
      const generated = await generateTestCasesFromTraces(
        traces,
        String(projectId || 'proj_support'),
        String(ownerId || 'local_demo'),
        mode
      );
      res.json(generated);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate test cases.',
      });
    }
  });

  // Run a single test case through: Sample Agent -> Deterministic Rules -> Isolated LLM Judge
  app.post('/api/eval/run-case', async (req, res) => {
    const started = Date.now();
    try {
      const { testCase, agentVersion, runId, projectId, ownerId, preferredMode } = req.body as {
        testCase: TestCase;
        agentVersion: AgentVersion;
        runId: string;
        projectId: string;
        ownerId: string;
        preferredMode?: ExecutionMethod;
      };

      if (!testCase || !agentVersion) {
        res.status(400).json({ error: 'Both testCase and agentVersion are required.' });
        return;
      }

      const mode: ExecutionMethod =
        preferredMode === 'deterministic_fallback' ? 'deterministic_fallback' : 'live_gemini';

      // Step 1: Execute Sample Agent
      const agentOut = await runSampleAgent(testCase.inputPrompt, agentVersion, mode);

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

      const evalResult: EvalResult = {
        id: `res_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
        runId: String(runId || `run_${Date.now().toString(36)}`),
        projectId: String(projectId || testCase.projectId),
        ownerId: String(ownerId || 'local_demo'),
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
      // Never convert execution error into a passing verdict
      const message = err instanceof Error ? err.message : 'Unexpected evaluation execution error';
      res.status(500).json({ error: message });
    }
  });

  // Compare two evaluation runs & detect regressions
  app.post('/api/eval/compare', (req, res) => {
    try {
      const { baselineRun, baselineResults, candidateRun, candidateResults } = req.body as {
        baselineRun: EvalRun;
        baselineResults: EvalResult[];
        candidateRun: EvalRun;
        candidateResults: EvalResult[];
      };
      if (!baselineRun || !candidateRun) {
        res.status(400).json({ error: 'Both baselineRun and candidateRun are required.' });
        return;
      }
      const comparison = compareEvaluationRuns(
        baselineRun,
        baselineResults ?? [],
        candidateRun,
        candidateResults ?? []
      );
      res.json(comparison);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Comparison failed.' });
    }
  });

  // Build report summary & recommendations
  app.post('/api/reports/generate', (req, res) => {
    try {
      const { targetRun, targetResults, baselineRun, baselineResults } = req.body as {
        targetRun: EvalRun;
        targetResults: EvalResult[];
        baselineRun?: EvalRun;
        baselineResults?: EvalResult[];
      };
      if (!targetRun) {
        res.status(400).json({ error: 'targetRun is required.' });
        return;
      }
      const comparison =
        baselineRun && baselineResults
          ? compareEvaluationRuns(baselineRun, baselineResults, targetRun, targetResults ?? [])
          : null;
      const report = buildReportRecommendations(targetRun, targetResults ?? [], comparison);
      res.json({ ...report, comparison });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Report generation failed.' });
    }
  });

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
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Valence Assurance server running on http://localhost:${PORT}`);
  });
}

startServer();
