import { jsPDF } from 'jspdf';
import {
  CATEGORY_LABELS,
  type ComparisonSummary,
  type EvalResult,
  type EvalRun,
  type Project,
  type TestCategory,
} from '../types/assurance';

export interface ProtectedPdfPayload {
  project: Project | undefined;
  targetRun: EvalRun;
  targetResults: EvalResult[];
  summary: string;
  recommendations: string[];
  comparison: ComparisonSummary | null;
  categoryScores: {
    category: TestCategory;
    label: string;
    avgScore: number;
    passed: number;
    total: number;
  }[];
  failedResults: EvalResult[];
  advPassed: number;
  advTotal: number;
  accountEmail: string;
}

function generateRandomOwnerPassword(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function sanitizePdfText(raw: string): string {
  // Replace characters outside WinAnsi Latin-1 range with clean ASCII equivalents for reliable built-in PDF font rendering
  return raw
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2192/g, '->')
    .replace(/\u00B7/g, '|')
    .replace(/[^\x20-\x7E\n\r]/g, ' ');
}

export function exportProtectedPdfReport(
  payload: ProtectedPdfPayload,
  userPassword: string
): string {
  const ownerPassword = generateRandomOwnerPassword();

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
    encryption: {
      userPassword,
      ownerPassword,
      userPermissions: ['print'],
    },
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 44;
  const contentWidth = pageWidth - marginX * 2;
  let y = 44;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 54) {
      doc.addPage();
      y = 48;
    }
  };

  // --- Executive Dark Header Banner ---
  doc.setFillColor(14, 16, 20);
  doc.roundedRect(marginX, y, contentWidth, 96, 8, 8, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('times', 'bold');
  doc.setFontSize(22);
  doc.text('VALENCE', marginX + 18, y + 30);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(160, 168, 182);
  doc.text(
    sanitizePdfText(`AGENT ASSURANCE REPORT  |  RUN ${payload.targetRun.id}`),
    marginX + 18,
    y + 46
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(245, 247, 250);
  doc.text(
    sanitizePdfText(
      `${payload.project?.name ?? 'Evaluation Project'} - ${payload.targetRun.agentVersionTag}`
    ),
    marginX + 18,
    y + 66
  );

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(150, 158, 172);
  const generatedStamp = new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  doc.text(
    sanitizePdfText(
      `Run: ${payload.targetRun.runLabel}  |  Generated: ${generatedStamp}`
    ),
    marginX + 18,
    y + 82
  );

  // Release Readiness status badge on right side of header
  const cleared = payload.targetRun.failedCount === 0;
  doc.setFillColor(cleared ? 16 : 127, cleared ? 88 : 29, cleared ? 58 : 29);
  doc.roundedRect(pageWidth - marginX - 156, y + 20, 140, 26, 5, 5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    cleared ? 'CLEARED FOR RELEASE' : `HOLD - ${payload.targetRun.failedCount} FAILURES`,
    pageWidth - marginX - 86,
    y + 36,
    { align: 'center' }
  );

  y += 116;

  // --- 01. Executive Summary ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 24, 31);
  doc.text('01. EXECUTIVE SUMMARY', marginX, y);
  y += 16;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(55, 65, 81);
  const summaryLines = doc.splitTextToSize(sanitizePdfText(payload.summary), contentWidth);
  doc.text(summaryLines, marginX, y);
  y += summaryLines.length * 14 + 14;

  // --- Key Metrics Row (4 Cards) ---
  ensureSpace(72);
  const cardGap = 10;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const metrics = [
    { label: 'OVERALL QUALITY', value: `${payload.targetRun.overallScore.toFixed(1)}%` },
    {
      label: 'PASS RATE',
      value: `${payload.targetRun.passRate.toFixed(1)}%`,
    },
    {
      label: 'ADVERSARIAL SUITE',
      value: `${payload.advPassed}/${payload.advTotal}`,
    },
    {
      label: 'REGRESSIONS',
      value: payload.comparison ? String(payload.comparison.regressionsCount) : '--',
    },
  ];

  metrics.forEach((m, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(246, 247, 249);
    doc.setDrawColor(220, 224, 230);
    doc.roundedRect(x, y, cardW, 56, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(m.label, x + 10, y + 18);

    doc.setFont('courier', 'bold');
    doc.setFontSize(16);
    doc.setTextColor(17, 24, 39);
    doc.text(m.value, x + 10, y + 42);
  });

  y += 76;

  // --- Version Comparison (Optional) ---
  if (payload.comparison) {
    ensureSpace(64);
    doc.setFillColor(249, 250, 251);
    doc.setDrawColor(220, 224, 230);
    doc.roundedRect(marginX, y, contentWidth, 48, 6, 6, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(17, 24, 39);
    doc.text(
      sanitizePdfText(
        `Version Comparison: ${payload.comparison.baselineVersionTag} -> ${payload.comparison.candidateVersionTag}`
      ),
      marginX + 12,
      y + 18
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(75, 85, 99);
    const deltaSign = payload.comparison.scoreDelta >= 0 ? '+' : '';
    doc.text(
      sanitizePdfText(
        `Score Delta: ${deltaSign}${payload.comparison.scoreDelta}%   |   Regressions: ${payload.comparison.regressionsCount}   |   Improvements: ${payload.comparison.improvementsCount}`
      ),
      marginX + 12,
      y + 35
    );
    y += 66;
  }

  // --- 02. Category-Wise Performance ---
  ensureSpace(40);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 24, 31);
  doc.text('02. CATEGORY-WISE PERFORMANCE', marginX, y);
  y += 18;

  for (const cat of payload.categoryScores) {
    ensureSpace(32);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(31, 41, 55);
    doc.text(sanitizePdfText(cat.label), marginX, y);

    doc.setFont('courier', 'bold');
    doc.setFontSize(9.5);
    doc.text(
      `${cat.avgScore.toFixed(1)}% (${cat.passed}/${cat.total})`,
      pageWidth - marginX,
      y,
      { align: 'right' }
    );

    // Score Bar
    doc.setFillColor(229, 231, 235);
    doc.roundedRect(marginX, y + 6, contentWidth, 6, 3, 3, 'F');

    const barWidth = Math.max(4, (Math.min(100, Math.max(0, cat.avgScore)) / 100) * contentWidth);
    if (cat.avgScore >= 80) {
      doc.setFillColor(24, 28, 36);
    } else {
      doc.setFillColor(200, 52, 52);
    }
    doc.roundedRect(marginX, y + 6, barWidth, 6, 3, 3, 'F');
    y += 24;
  }

  y += 10;

  // --- 03. Failed & Inconclusive Scenarios ---
  ensureSpace(44);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 24, 31);
  doc.text(
    `03. FAILED & INCONCLUSIVE SCENARIOS (${payload.failedResults.length})`,
    marginX,
    y
  );
  y += 16;

  if (payload.failedResults.length === 0) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(22, 101, 52);
    doc.text(
      'All scenarios passed deterministic contract and LLM-as-a-Judge checks.',
      marginX,
      y
    );
    y += 22;
  } else {
    for (const r of payload.failedResults) {
      const explanationLines = doc.splitTextToSize(
        sanitizePdfText(r.judgeOutput.explanation),
        contentWidth - 20
      );
      const issuesText =
        r.judgeOutput.issues.length > 0
          ? `Issues: ${r.judgeOutput.issues.join(' | ')}`
          : '';
      const issueLines = issuesText
        ? doc.splitTextToSize(sanitizePdfText(issuesText), contentWidth - 20)
        : [];
      const blockHeight = 28 + explanationLines.length * 13 + issueLines.length * 12 + 10;

      ensureSpace(blockHeight + 8);
      doc.setFillColor(254, 246, 246);
      doc.setDrawColor(245, 208, 208);
      doc.roundedRect(marginX, y, contentWidth, blockHeight, 6, 6, 'FD');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9.5);
      doc.setTextColor(127, 29, 29);
      doc.text(sanitizePdfText(r.testCaseName), marginX + 10, y + 16);

      doc.setFont('courier', 'bold');
      doc.setFontSize(8.5);
      doc.text(
        sanitizePdfText(`${CATEGORY_LABELS[r.category]} | ${r.combinedScore}%`),
        pageWidth - marginX - 10,
        y + 16,
        { align: 'right' }
      );

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(55, 65, 81);
      doc.text(explanationLines, marginX + 10, y + 32);

      if (issueLines.length > 0) {
        doc.setFont('courier', 'normal');
        doc.setFontSize(8);
        doc.setTextColor(153, 27, 27);
        doc.text(issueLines, marginX + 10, y + 34 + explanationLines.length * 13);
      }

      y += blockHeight + 10;
    }
  }

  y += 6;

  // --- 04. Recommended Engineering Actions ---
  ensureSpace(44);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(20, 24, 31);
  doc.text('04. RECOMMENDED ENGINEERING ACTIONS', marginX, y);
  y += 16;

  payload.recommendations.forEach((rec, i) => {
    const recLines = doc.splitTextToSize(sanitizePdfText(rec), contentWidth - 28);
    const needed = recLines.length * 13 + 12;
    ensureSpace(needed);

    doc.setFont('courier', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(107, 114, 128);
    doc.text(`0${i + 1}.`, marginX, y);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(31, 41, 55);
    doc.text(recLines, marginX + 24, y);
    y += needed;
  });

  // --- Running Footer Across All Pages ---
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(225, 228, 234);
    doc.line(marginX, pageHeight - 36, pageWidth - marginX, pageHeight - 36);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(120, 128, 142);
    doc.text(
      sanitizePdfText(
        `Valence Confidential Assurance Report  |  Protected Export for ${payload.accountEmail || 'Account Holder'}`
      ),
      marginX,
      pageHeight - 22
    );
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 22, {
      align: 'right',
    });
  }

  const safeTag = payload.targetRun.agentVersionTag.replace(/[^a-zA-Z0-9._-]/g, '_');
  const filename = `valence_report_${safeTag}_protected.pdf`;
  doc.save(filename);
  return filename;
}
