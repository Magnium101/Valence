import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowRight, ShieldCheck } from 'lucide-react';

const HERO_IMG_SRC = '/src/assets/images/valence_hero_core_1797230827066.jpg';
const LOGO_SRC = '/src/assets/images/valence_brand_logo_1797230829682.jpg';

interface LandingViewProps {
  onGetStarted: () => void;
  onSignIn: () => void;
}

const FEATURES = [
  {
    index: '01',
    title: 'Trace Ingestion & Validation',
    description:
      'Import JSON conversation histories with strict schema diagnostics and turn-by-turn tool inspection.',
  },
  {
    index: '02',
    title: 'Golden & Adversarial Test Synthesis',
    description:
      'Generate reviewable golden benchmarks, privacy probes, and prompt-injection stress tests from real traces.',
  },
  {
    index: '03',
    title: 'Isolated LLM-as-a-Judge & Deterministic Rules',
    description:
      'Score agent behavior across correctness, safety, and policy adherence using an independent rubric evaluator.',
  },
  {
    index: '04',
    title: 'Version Regression Assurance',
    description:
      'Compare candidate agent builds against baseline runs side by side to catch silent regressions before release.',
  },
];

const FEATURE_CYCLE_MS = 4400;

export const LandingView: React.FC<LandingViewProps> = ({ onGetStarted, onSignIn }) => {
  const prefersReducedMotion = useReducedMotion();
  const [heroError, setHeroError] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const [activeFeatureIdx, setActiveFeatureIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  useEffect(() => {
    if (prefersReducedMotion || isPaused) return;
    const timer = window.setInterval(() => {
      setActiveFeatureIdx((prev) => (prev + 1) % FEATURES.length);
    }, FEATURE_CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPaused]);

  const activeFeature = FEATURES[activeFeatureIdx];

  return (
    <div className="relative min-h-[100dvh] bg-[#090A0D] text-[#F5F7FA] overflow-x-hidden flex flex-col">
      {/* Atmospheric monochrome backdrop */}
      <div className="pointer-events-none absolute inset-0" aria-hidden="true">
        {!heroError && (
          <img
            src={HERO_IMG_SRC}
            alt=""
            referrerPolicy="no-referrer"
            onError={() => setHeroError(true)}
            className="w-full h-full object-cover object-center opacity-[0.20] scale-105"
          />
        )}
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 75% 60% at 50% 24%, rgba(255,255,255,0.05) 0%, rgba(9,10,13,0.82) 56%, rgba(9,10,13,0.98) 100%)',
          }}
        />
        <div
          className="absolute inset-x-0 top-0 h-px"
          style={{
            background:
              'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.18) 50%, transparent 100%)',
          }}
        />
      </div>

      {/* Quiet 2-zone header */}
      <header className="relative z-10 w-full max-w-6xl mx-auto px-5 sm:px-6 md:px-10 h-16 sm:h-20 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/15 bg-[#121419] flex items-center justify-center shrink-0">
            {!logoError ? (
              <img
                src={LOGO_SRC}
                alt="Valence"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-white" />
            )}
          </div>
          <span className="font-luxury text-[21px] sm:text-[22px] font-semibold tracking-[0.04em] text-white">
            Valence
          </span>
        </div>

        <button
          type="button"
          onClick={onSignIn}
          className="px-4 py-2 rounded-lg text-[13px] font-medium text-[#C5CCD8] hover:text-white border border-white/[0.10] hover:border-white/25 bg-white/[0.03] hover:bg-white/[0.07] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Sign In
        </button>
      </header>

      {/* Single-viewport editorial centerpiece */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-6 md:px-10 py-6 sm:py-8 max-w-4xl mx-auto w-full">
        {/* Luxury brand heading */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
          className="text-center max-w-3xl"
        >
          <p className="text-[10.5px] sm:text-[11px] uppercase tracking-[0.28em] sm:tracking-[0.32em] text-[#8E96A6] font-medium mb-3 sm:mb-4">
            AI Agent Evaluation &amp; Assurance Laboratory
          </p>

          <h1
            className="font-luxury font-semibold text-white leading-[0.94] tracking-[0.02em]"
            style={{ fontSize: 'clamp(3.25rem, 8.4vw, 6.25rem)' }}
          >
            Valence
          </h1>

          <div
            className="mx-auto my-5 h-px w-24 sm:w-28"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
            }}
          />

          <p className="font-luxury italic text-[20px] sm:text-[24px] md:text-[26px] text-[#D7DCE5] tracking-[0.01em]">
            Evaluate. Validate. Deploy with Confidence.
          </p>
        </motion.div>

        {/* Single-Slot Rotating Crossfade Feature Stage */}
        <motion.section
          aria-label="Core platform capabilities"
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: prefersReducedMotion ? 0 : 0.25, ease: [0.22, 1, 0.36, 1] }}
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          onFocus={() => setIsPaused(true)}
          onBlur={() => setIsPaused(false)}
          className="mt-8 sm:mt-10 w-full max-w-xl"
        >
          <div className="relative rounded-2xl bg-[#111318]/80 backdrop-blur-md border border-white/[0.09] px-6 py-6 sm:px-8 sm:py-7 min-h-[144px] sm:min-h-[138px] flex items-center shadow-[0_24px_60px_-28px_rgba(0,0,0,0.9)]">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeFeature.index}
                initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -6 }}
                transition={{ duration: 0.52, ease: [0.22, 1, 0.36, 1] }}
                className="w-full"
              >
                <div className="flex items-start gap-4">
                  <span className="font-mono text-[12px] text-[#8E96A6] pt-1 shrink-0 tabular-nums tracking-[0.08em]">
                    {activeFeature.index}
                  </span>
                  <div className="space-y-1.5 min-w-0">
                    <h2 className="text-[15.5px] sm:text-[16.5px] font-semibold text-white tracking-[-0.01em]">
                      {activeFeature.title}
                    </h2>
                    <p className="text-[13.5px] sm:text-[14px] leading-relaxed text-[#A3ABB9]">
                      {activeFeature.description}
                    </p>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </div>

          {/* Minimalist Hairline Step Selector */}
          <div
            className="mt-4 flex items-center justify-center gap-2.5"
            role="tablist"
            aria-label="Select featured capability"
          >
            {FEATURES.map((f, idx) => {
              const isCurrent = idx === activeFeatureIdx;
              return (
                <button
                  key={f.index}
                  type="button"
                  role="tab"
                  aria-selected={isCurrent}
                  aria-label={`${f.index} ${f.title}`}
                  onClick={() => setActiveFeatureIdx(idx)}
                  className="group py-2 px-1 flex items-center gap-1.5 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-white/40 rounded"
                >
                  <span
                    className={`block h-[2px] rounded-full transition-all duration-500 ${
                      isCurrent
                        ? 'w-9 bg-white'
                        : 'w-4 bg-white/20 group-hover:bg-white/45'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </motion.section>

        {/* Luxury Get Started CTA */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.65,
            delay: prefersReducedMotion ? 0 : 0.4,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-7 sm:mt-9 flex flex-col items-center gap-3.5"
        >
          <button
            type="button"
            onClick={onGetStarted}
            className="btn-luxury group inline-flex items-center gap-3 px-8 py-3.5 rounded-xl text-[14.5px] font-semibold tracking-[0.02em] whitespace-nowrap cursor-pointer"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-300 ease-out group-hover:translate-x-1" />
          </button>

          <button
            type="button"
            onClick={onSignIn}
            className="text-[13px] text-[#8A92A2] hover:text-white transition-colors cursor-pointer"
          >
            Already have a Valence account?{' '}
            <span className="text-[#D8DDE6] underline underline-offset-4 decoration-white/25 hover:decoration-white">
              Sign in
            </span>
          </button>
        </motion.div>
      </main>

      {/* Quiet footer */}
      <footer className="relative z-10 py-4 px-5 text-center text-[11.5px] text-[#666E7E] shrink-0">
        Valence Assurance Harness · Precision Evaluation for Production AI Agents
      </footer>
    </div>
  );
};
