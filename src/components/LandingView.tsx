import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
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

export const LandingView: React.FC<LandingViewProps> = ({ onGetStarted, onSignIn }) => {
  const prefersReducedMotion = useReducedMotion();
  const [heroError, setHeroError] = useState(false);
  const [logoError, setLogoError] = useState(false);

  return (
    <div className="relative min-h-screen bg-[#090A0D] text-[#F5F7FA] overflow-hidden flex flex-col">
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
      <header className="relative z-10 w-full max-w-6xl mx-auto px-6 md:px-10 h-20 flex items-center justify-between">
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
          <span className="font-luxury text-[22px] font-semibold tracking-[0.04em] text-white">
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

      {/* Main editorial showcase */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 md:px-10 py-10 md:py-14 max-w-5xl mx-auto w-full">
        {/* Luxury brand centerpiece */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.75, ease: [0.22, 1, 0.36, 1] }}
          className="text-center max-w-3xl"
        >
          <p className="text-[11px] uppercase tracking-[0.32em] text-[#8E96A6] font-medium mb-4">
            AI Agent Evaluation &amp; Assurance Laboratory
          </p>

          <h1
            className="font-luxury font-semibold text-white leading-[0.95] tracking-[0.02em]"
            style={{ fontSize: 'clamp(3.75rem, 8.8vw, 6.75rem)' }}
          >
            Valence
          </h1>

          <div
            className="mx-auto my-6 h-px w-28"
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.42) 50%, transparent 100%)',
            }}
          />

          <p className="font-luxury italic text-[22px] md:text-[26px] text-[#D7DCE5] tracking-[0.01em]">
            Evaluate. Validate. Deploy with Confidence.
          </p>
        </motion.div>

        {/* Sequentially fading features (one by one) */}
        <section
          aria-label="Core platform capabilities"
          className="mt-12 md:mt-14 w-full grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5"
        >
          {FEATURES.map((feature, index) => (
            <motion.div
              key={feature.index}
              initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.6,
                delay: prefersReducedMotion ? 0 : 0.48 + index * 0.32,
                ease: [0.22, 1, 0.36, 1],
              }}
              className="group rounded-2xl bg-[#111318]/80 backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] px-6 py-5 transition-colors"
            >
              <div className="flex items-start gap-4">
                <span className="font-mono text-[11.5px] text-[#7D8596] pt-0.5 shrink-0 tabular-nums">
                  {feature.index}
                </span>
                <div className="space-y-1.5">
                  <h2 className="text-[15px] font-semibold text-white tracking-[-0.01em]">
                    {feature.title}
                  </h2>
                  <p className="text-[13.5px] leading-relaxed text-[#9AA2B1]">
                    {feature.description}
                  </p>
                </div>
              </div>
            </motion.div>
          ))}
        </section>

        {/* Luxury Get Started CTA */}
        <motion.div
          initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: 0.65,
            delay: prefersReducedMotion ? 0 : 0.48 + FEATURES.length * 0.32 + 0.1,
            ease: [0.22, 1, 0.36, 1],
          }}
          className="mt-11 md:mt-12 flex flex-col items-center gap-4"
        >
          <button
            type="button"
            onClick={onGetStarted}
            className="btn-luxury group inline-flex items-center gap-3 px-8 py-3.5 rounded-xl text-[14.5px] font-semibold tracking-[0.02em] whitespace-nowrap cursor-pointer"
          >
            <span>Get Started</span>
            <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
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
      <footer className="relative z-10 py-5 px-6 text-center text-[11.5px] text-[#666E7E]">
        Valence Assurance Harness · Precision Evaluation for Production AI Agents
      </footer>
    </div>
  );
};
