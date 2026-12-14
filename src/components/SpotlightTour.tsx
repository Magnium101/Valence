import React, { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Check, X } from 'lucide-react';
import type { NavSection } from '../types/assurance';

export interface TourStep {
  id: string;
  target: string;
  fallbackTarget?: string;
  title: string;
  description: string;
  sectionHint: NavSection;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'project',
    target: 'tour-create-project',
    fallbackTarget: 'tour-nav-projects',
    title: 'Create Your First Project',
    description:
      'Start here to create an evaluation project and register versioned AI agent prompts you want to test.',
    sectionHint: 'dashboard',
  },
  {
    id: 'traces',
    target: 'tour-nav-traces',
    title: 'Upload Conversation Traces',
    description:
      'Import real JSON agent conversation logs here with instant schema validation and turn-by-turn inspection.',
    sectionHint: 'traces',
  },
  {
    id: 'tests',
    target: 'tour-nav-test-cases',
    title: 'Build & Approve Test Cases',
    description:
      'Synthesize golden answers and adversarial scenarios from traces, refine deterministic rules, and approve tests.',
    sectionHint: 'test_cases',
  },
  {
    id: 'runner',
    target: 'tour-nav-runner',
    title: 'Run Agent Evaluations',
    description:
      'Execute any agent version against your approved test suite using deterministic rules and an isolated LLM-as-a-Judge.',
    sectionHint: 'runner',
  },
  {
    id: 'comparisons',
    target: 'tour-nav-comparisons',
    title: 'Compare Versions & Catch Regressions',
    description:
      'Compare two evaluation runs side by side to spot score drops or newly introduced failures before shipping.',
    sectionHint: 'comparisons',
  },
];

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface SpotlightTourProps {
  open: boolean;
  onComplete: () => void;
  onSkip: () => void;
  onEnsureMobileSidebar?: (open: boolean) => void;
}

export const SpotlightTour: React.FC<SpotlightTourProps> = ({
  open,
  onComplete,
  onSkip,
  onEnsureMobileSidebar,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [stepIndex, setStepIndex] = useState(0);
  const [rect, setRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState({ width: 1280, height: 800 });

  const currentStep = TOUR_STEPS[stepIndex];

  const measureTarget = useCallback(() => {
    if (!open || !currentStep) return;

    setViewport({ width: window.innerWidth, height: window.innerHeight });

    const findVisibleEl = (attr: string): HTMLElement | null => {
      const nodes = document.querySelectorAll<HTMLElement>(`[data-tour-target="${attr}"]`);
      for (const node of nodes) {
        const box = node.getBoundingClientRect();
        if (box.width > 0 && box.height > 0) {
          return node;
        }
      }
      return null;
    };

    const el =
      findVisibleEl(currentStep.target) ||
      (currentStep.fallbackTarget ? findVisibleEl(currentStep.fallbackTarget) : null);

    if (!el) {
      setRect(null);
      return;
    }

    el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });

    const box = el.getBoundingClientRect();
    const pad = 6;
    setRect({
      top: Math.max(4, box.top - pad),
      left: Math.max(4, box.left - pad),
      width: box.width + pad * 2,
      height: box.height + pad * 2,
    });
  }, [open, currentStep]);

  // On mobile viewports, open sidebar drawer for sidebar nav steps (steps 1..4)
  useEffect(() => {
    if (!open) return;
    const isMobile = window.innerWidth < 1024;
    if (isMobile && onEnsureMobileSidebar) {
      const needsSidebar = currentStep.target.startsWith('tour-nav-');
      onEnsureMobileSidebar(needsSidebar);
    }
    const timer = window.setTimeout(measureTarget, 90);
    return () => window.clearTimeout(timer);
  }, [open, stepIndex, currentStep, measureTarget, onEnsureMobileSidebar]);

  useEffect(() => {
    if (!open) return;
    measureTarget();
    window.addEventListener('resize', measureTarget);
    window.addEventListener('scroll', measureTarget, true);
    return () => {
      window.removeEventListener('resize', measureTarget);
      window.removeEventListener('scroll', measureTarget, true);
    };
  }, [open, measureTarget]);

  const handleNext = useCallback(() => {
    if (stepIndex >= TOUR_STEPS.length - 1) {
      if (onEnsureMobileSidebar) onEnsureMobileSidebar(false);
      onComplete();
      return;
    }
    setStepIndex((prev) => prev + 1);
  }, [stepIndex, onComplete, onEnsureMobileSidebar]);

  const handlePrev = useCallback(() => {
    setStepIndex((prev) => Math.max(0, prev - 1));
  }, []);

  const handleSkip = useCallback(() => {
    if (onEnsureMobileSidebar) onEnsureMobileSidebar(false);
    onSkip();
  }, [onSkip, onEnsureMobileSidebar]);

  // Reset to step 0 when re-opened
  useEffect(() => {
    if (open) {
      setStepIndex(0);
    }
  }, [open]);

  // Keyboard navigation
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleSkip();
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        handleNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, handleNext, handlePrev, handleSkip]);

  if (!open || !currentStep) return null;

  // Compute smart floating card coordinates around the spotlighted target
  const cardWidth = Math.min(352, viewport.width - 32);
  const cardEstHeight = 224;
  let cardLeft = Math.max(16, (viewport.width - cardWidth) / 2);
  let cardTop = Math.max(24, (viewport.height - cardEstHeight) / 2);

  if (rect) {
    const isLeftSidebar = rect.left < 280 && rect.width < 280;
    if (isLeftSidebar && rect.left + rect.width + 20 + cardWidth <= viewport.width - 16) {
      // Float neatly to the right of sidebar nav item
      cardLeft = rect.left + rect.width + 20;
      cardTop = Math.min(
        Math.max(16, rect.top - 16),
        viewport.height - cardEstHeight - 16
      );
    } else if (isLeftSidebar && viewport.width < 1024) {
      // On narrow mobile screens, dock card cleanly at bottom or top opposite the spotlighted nav row
      cardLeft = Math.max(16, (viewport.width - cardWidth) / 2);
      const targetCenterY = rect.top + rect.height / 2;
      cardTop =
        targetCenterY < viewport.height * 0.55
          ? Math.max(16, viewport.height - cardEstHeight - 16)
          : 16;
    } else if (rect.top + rect.height + 18 + cardEstHeight <= viewport.height - 16) {
      // Float neatly below target button
      cardLeft = Math.min(
        Math.max(16, rect.left),
        viewport.width - cardWidth - 16
      );
      cardTop = rect.top + rect.height + 18;
    } else {
      // Float neatly above target button
      cardLeft = Math.min(
        Math.max(16, rect.left),
        viewport.width - cardWidth - 16
      );
      cardTop = Math.max(16, rect.top - cardEstHeight - 18);
    }
  }

  const isLastStep = stepIndex === TOUR_STEPS.length - 1;

  return (
    <div
      className="fixed inset-0 z-[75]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="spotlight-tour-title"
    >
      {/* Dimmed full-screen backdrop with live transparent spotlight cutout */}
      <svg
        className="fixed inset-0 w-full h-full pointer-events-auto"
        width={viewport.width}
        height={viewport.height}
        aria-hidden="true"
      >
        <defs>
          <mask id="valence-spotlight-mask">
            <rect x="0" y="0" width={viewport.width} height={viewport.height} fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx="12"
                ry="12"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width={viewport.width}
          height={viewport.height}
          fill="rgba(5, 6, 9, 0.80)"
          mask="url(#valence-spotlight-mask)"
        />
      </svg>

      {/* Luminous spotlight focus frame highlighting the guided button */}
      {rect && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl transition-all duration-200 ease-out"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
            border: '1.5px solid rgba(255, 255, 255, 0.72)',
            boxShadow:
              '0 0 0 4px rgba(255, 255, 255, 0.08), 0 0 32px 2px rgba(255, 255, 255, 0.22)',
          }}
        />
      )}

      {/* Sleek dark-glass guided tour card */}
      <motion.div
        key={currentStep.id}
        initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: 'easeOut' }}
        className="surface-luxury-card fixed rounded-2xl p-5 sm:p-6 pointer-events-auto"
        style={{
          top: cardTop,
          left: cardLeft,
          width: cardWidth,
        }}
      >
        <div className="flex items-center justify-between gap-3 mb-3">
          <span className="font-mono text-[11px] uppercase tracking-[0.16em] text-[#9BA3B2] tabular-nums">
            Step 0{stepIndex + 1} / 0{TOUR_STEPS.length}
          </span>
          <button
            type="button"
            onClick={handleSkip}
            className="inline-flex items-center gap-1 text-[12px] text-[#8E96A6] hover:text-white transition-colors cursor-pointer"
          >
            <span>Skip</span>
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        <h3
          id="spotlight-tour-title"
          className="text-[16px] font-semibold text-white tracking-[-0.01em]"
        >
          {currentStep.title}
        </h3>

        <p className="mt-2 text-[13px] leading-relaxed text-[#A3AAB8]">
          {currentStep.description}
        </p>

        {/* Progress bars + sleek arrow navigation */}
        <div className="mt-5 pt-4 border-t border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            {TOUR_STEPS.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1 rounded-full transition-all duration-200 ${
                  idx === stepIndex
                    ? 'w-5 bg-white'
                    : idx < stepIndex
                      ? 'w-2 bg-white/45'
                      : 'w-2 bg-white/15'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handlePrev}
              disabled={stepIndex === 0}
              aria-label="Previous tour step"
              className="w-8 h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.10] text-white flex items-center justify-center disabled:opacity-30 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="btn-luxury h-8 px-3.5 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>{isLastStep ? 'Finish' : 'Next'}</span>
              {isLastStep ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <ArrowRight className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      </motion.div>
    </div>
  );
};
