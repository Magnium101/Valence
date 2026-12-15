import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, Play } from 'lucide-react';
import heroCoreImg from '../assets/images/valence_hero_core_1797230827066.jpg';
import {
  FILM_STORYBOARD,
  WALKTHROUGH_AUDIO_URL,
  WALKTHROUGH_TOTAL_SEC,
  type FilmChapter,
} from '../data/filmStoryboard';
import {
  getCachedMediaBlobUrl,
  getReadyMediaBlobUrl,
  releaseMediaBlobUrl,
} from '../lib/browserCache';
import type { ValenceWalkthroughFilmHandle } from './ValenceWalkthroughFilm';

const loadWalkthroughFilm = () => import('./ValenceWalkthroughFilm');
const LazyValenceWalkthroughFilm = lazy(() =>
  loadWalkthroughFilm().then((m) => ({ default: m.ValenceWalkthroughFilm }))
);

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
const LUXURY_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const LandingView: React.FC<LandingViewProps> = ({ onGetStarted, onSignIn }) => {
  const prefersReducedMotion = useReducedMotion();
  const [heroError, setHeroError] = useState(false);
  const [activeFeatureIdx, setActiveFeatureIdx] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isWatchingFilm, setIsWatchingFilm] = useState(false);
  const [filmMounted, setFilmMounted] = useState(false);
  // Only discrete UI transitions trigger React re-renders (max ~11 updates in 3 minutes instead of 10,800!)
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [isInClosingPitch, setIsInClosingPitch] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const filmRef = useRef<ValenceWalkthroughFilmHandle | null>(null);
  const chapterProgressRef = useRef<HTMLSpanElement | null>(null);
  const cachedBlobUrlRef = useRef<string | null>(null);
  const holdsBlobLeaseRef = useRef(false);
  const pendingSeekSecRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const audioFadeRef = useRef<number | null>(null);
  const prefetchedRef = useRef(false);
  const isWatchingFilmRef = useRef(false);

  const warmFilmAssets = useCallback(() => {
    if (prefetchedRef.current) return;
    prefetchedRef.current = true;
    void loadWalkthroughFilm();

    const ready = getReadyMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
    if (ready) {
      cachedBlobUrlRef.current = ready;
    }

    void getCachedMediaBlobUrl(WALKTHROUGH_AUDIO_URL).then((blobUrl) => {
      if (!prefetchedRef.current) {
        if (blobUrl.startsWith('blob:')) releaseMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
        return;
      }
      if (blobUrl.startsWith('blob:')) {
        holdsBlobLeaseRef.current = true;
        cachedBlobUrlRef.current = blobUrl;
      }
      const audio = audioRef.current;
      // Only attach while idle BEFORE playback starts; never hot-swap src mid-playback
      if (audio && !isWatchingFilmRef.current && audio.paused && !audio.getAttribute('src')) {
        audio.src = blobUrl;
        audio.load();
      }
    });
  }, []);

  const clearFilmTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (audioFadeRef.current !== null) {
      window.clearInterval(audioFadeRef.current);
      audioFadeRef.current = null;
    }
  }, []);

  const releaseFilmAudioMemory = useCallback(() => {
    pendingSeekSecRef.current = null;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 1;
      audio.removeAttribute('src');
      audio.load();
    }
    cachedBlobUrlRef.current = null;
    prefetchedRef.current = false;
    if (holdsBlobLeaseRef.current) {
      holdsBlobLeaseRef.current = false;
      releaseMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
    }
  }, []);

  const stopFilmImmediately = useCallback(() => {
    clearFilmTimers();
    isWatchingFilmRef.current = false;
    releaseFilmAudioMemory();
    setActiveChapterIdx(0);
    setIsInClosingPitch(false);
    setFilmMounted(false);
  }, [clearFilmTimers, releaseFilmAudioMemory]);

  const flushPendingSeekAndPlay = useCallback((audio: HTMLAudioElement) => {
    if (!isWatchingFilmRef.current) return;
    if (pendingSeekSecRef.current !== null && audio.readyState >= 1) {
      const target = pendingSeekSecRef.current;
      pendingSeekSecRef.current = null;
      try {
        audio.currentTime = target;
      } catch {
        // Ignore out-of-range transient errors
      }
      filmRef.current?.syncToTime(target);
    }
    audio.volume = 1;
    if (audio.paused && !audio.ended) {
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.catch(() => {});
      }
    }
  }, []);

  const handleStartFilm = useCallback(() => {
    if (isWatchingFilmRef.current) return;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }

    warmFilmAssets();
    clearFilmTimers();
    pendingSeekSecRef.current = null;
    isWatchingFilmRef.current = true;
    setActiveChapterIdx(0);
    setIsInClosingPitch(false);
    setFilmMounted(true);
    setIsWatchingFilm(true);

    const audio = audioRef.current;
    if (!audio) return;

    const readyBlob = cachedBlobUrlRef.current || getReadyMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
    const targetSrc = readyBlob || WALKTHROUGH_AUDIO_URL;
    const currentAttr = audio.getAttribute('src');
    if (currentAttr !== targetSrc) {
      audio.src = targetSrc;
    }
    try {
      audio.currentTime = 0;
    } catch {
      pendingSeekSecRef.current = 0;
    }
    audio.volume = 1;
    audio.muted = false;
    filmRef.current?.syncToTime(0);

    const playPromise = audio.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise.catch(() => {
        if (!isWatchingFilmRef.current) return;
        audio.muted = true;
        audio.play().catch(() => {});
      });
    }
  }, [clearFilmTimers, warmFilmAssets]);

  const handleSelectChapter = useCallback((chapter: FilmChapter) => {
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const audio = audioRef.current;
    const targetSec =
      chapter.startSec === 0 ? 0 : Math.min(WALKTHROUGH_TOTAL_SEC - 0.5, chapter.startSec + 0.05);

    // Snap visual stage immediately on the current frame for instant perceived responsiveness
    filmRef.current?.syncToTime(targetSec);

    if (!audio) return;

    // Ensure audio has a valid src if not yet assigned
    if (!audio.getAttribute('src')) {
      audio.src = cachedBlobUrlRef.current || WALKTHROUGH_AUDIO_URL;
      pendingSeekSecRef.current = targetSec;
      audio.load();
      return;
    }

    // If metadata isn't ready yet, queue single latest targetSec (applied automatically in onLoadedMetadata/onCanPlay)
    if (audio.readyState < 1) {
      pendingSeekSecRef.current = targetSec;
      return;
    }

    pendingSeekSecRef.current = null;
    audio.volume = 1;
    try {
      audio.currentTime = targetSec;
    } catch {
      pendingSeekSecRef.current = targetSec;
    }

    // Always ensure playback resumes synchronously inside the user click gesture
    if (audio.paused || audio.ended) {
      audio.play().catch(() => {});
    }
    filmRef.current?.syncToTime(targetSec);
  }, []);

  const handleExitFilm = useCallback(() => {
    if (!isWatchingFilmRef.current) return;
    isWatchingFilmRef.current = false;

    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (audioFadeRef.current !== null) {
      window.clearInterval(audioFadeRef.current);
      audioFadeRef.current = null;
    }
    setIsWatchingFilm(false);

    if (prefersReducedMotion) {
      stopFilmImmediately();
      return;
    }

    const audio = audioRef.current;
    if (audio && !audio.paused && !audio.ended) {
      const startVol = audio.volume;
      const steps = 8;
      let step = 0;
      audioFadeRef.current = window.setInterval(() => {
        step += 1;
        audio.volume = Math.max(0, startVol * (1 - step / steps));
        if (step >= steps && audioFadeRef.current !== null) {
          window.clearInterval(audioFadeRef.current);
          audioFadeRef.current = null;
        }
      }, 30);
    }

    exitTimerRef.current = window.setTimeout(() => {
      stopFilmImmediately();
    }, 520);
  }, [prefersReducedMotion, stopFilmImmediately]);

  const handleGetStartedFromFilm = useCallback(() => {
    stopFilmImmediately();
    setIsWatchingFilm(false);
    onGetStarted();
  }, [onGetStarted, stopFilmImmediately]);

  useEffect(() => {
    if (prefersReducedMotion || isPaused || isWatchingFilm) return;
    const timer = window.setInterval(() => {
      setActiveFeatureIdx((prev) => (prev + 1) % FEATURES.length);
    }, FEATURE_CYCLE_MS);
    return () => window.clearInterval(timer);
  }, [prefersReducedMotion, isPaused, isWatchingFilm]);

  // Block all keyboard controls (Space, Enter, arrows, Escape, etc.) during film playback
  useEffect(() => {
    if (!isWatchingFilm) return;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    const suppressKeyboardControls = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', suppressKeyboardControls, true);
    window.addEventListener('keyup', suppressKeyboardControls, true);
    return () => {
      window.removeEventListener('keydown', suppressKeyboardControls, true);
      window.removeEventListener('keyup', suppressKeyboardControls, true);
    };
  }, [isWatchingFilm]);

  useEffect(() => {
    return () => {
      clearFilmTimers();
      releaseFilmAudioMemory();
    };
  }, [clearFilmTimers, releaseFilmAudioMemory]);

  const brandLockupVisible = !isWatchingFilm || isInClosingPitch;
  const activeFeature = FEATURES[activeFeatureIdx];
  const transitionDuration = prefersReducedMotion ? 0.16 : 0.48;

  return (
    <div
      className={`relative w-full text-[#F5F7FA] transition-colors duration-500 ${
        isWatchingFilm
          ? 'h-[100dvh] overflow-hidden bg-[#090A0D]'
          : 'min-h-[100dvh] overflow-x-hidden bg-[#090A0D]'
      }`}
    >
      {/* On-demand hidden audio clock — 0 bytes loaded or held in RAM until Watch Film intent */}
      <audio
        ref={audioRef}
        preload="none"
        onLoadedMetadata={(e) => flushPendingSeekAndPlay(e.currentTarget)}
        onCanPlay={(e) => flushPendingSeekAndPlay(e.currentTarget)}
        onError={(e) => {
          const el = e.currentTarget;
          if (!isWatchingFilmRef.current) return;
          const curr = el.getAttribute('src') || '';
          if (curr.startsWith('blob:')) {
            cachedBlobUrlRef.current = null;
            el.src = WALKTHROUGH_AUDIO_URL;
            el.load();
          }
        }}
        onEnded={handleExitFilm}
        className="hidden"
      />

      {/* Layer 1: Atmospheric monochrome landing backdrop */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isWatchingFilm ? 0 : 1 }}
        transition={{ duration: transitionDuration, ease: LUXURY_EASE }}
        className="pointer-events-none fixed inset-0 z-0"
      >
        {!heroError && (
          <img
            src={heroCoreImg}
            alt=""
            decoding="async"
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
      </motion.div>

      {/* Layer 2: Seamless In-Place Full-Window Live Valence Cinema Stage (Lazy-Loaded) */}
      <motion.div
        aria-hidden={!isWatchingFilm}
        initial={false}
        animate={{
          opacity: isWatchingFilm ? 1 : 0,
          scale: isWatchingFilm || prefersReducedMotion ? 1 : 1.012,
        }}
        transition={{ duration: transitionDuration, ease: LUXURY_EASE }}
        className={`fixed inset-0 z-20 h-[100dvh] w-full bg-[#050608] overflow-hidden flex items-center justify-center ${
          isWatchingFilm ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        {filmMounted && (
          <Suspense fallback={<div className="w-full h-full bg-[#07080B]" />}>
            <LazyValenceWalkthroughFilm
              ref={filmRef}
              audioRef={audioRef}
              reserveLeftRail
              hideClosingLockup
              chapterProgressBarRef={chapterProgressRef}
              onChapterChange={setActiveChapterIdx}
              onClosingPitchChange={setIsInClosingPitch}
              onFilmComplete={handleExitFilm}
            />
          </Suspense>
        )}
      </motion.div>

      {/* Layer 3: Left-Side Vertical Chapter Rail with Smooth Dark-to-Transparent Gradient (left to right) */}
      <motion.aside
        aria-label="Film chapters"
        aria-hidden={!isWatchingFilm}
        initial={false}
        animate={{
          opacity: isWatchingFilm ? (isInClosingPitch ? 0.28 : 1) : 0,
          x: isWatchingFilm || prefersReducedMotion ? 0 : -14,
        }}
        transition={{
          duration: prefersReducedMotion ? 0.15 : 0.52,
          delay: isWatchingFilm && !isInClosingPitch && !prefersReducedMotion ? 0.14 : 0,
          ease: LUXURY_EASE,
        }}
        style={{
          background:
            'linear-gradient(90deg, rgba(5,6,8,0.94) 0%, rgba(5,6,8,0.82) 52%, rgba(5,6,8,0.34) 80%, rgba(5,6,8,0) 100%)',
          paddingLeft: 'env(safe-area-inset-left)',
        }}
        className="fixed inset-y-0 left-0 z-30 w-[166px] sm:w-[232px] md:w-[264px] pointer-events-none flex flex-col justify-center"
      >
        <div
          className={`pl-3 sm:pl-5 md:pl-6 pr-6 sm:pr-10 py-3 sm:py-5 max-h-[100dvh] flex flex-col justify-center ${
            isWatchingFilm ? 'pointer-events-auto' : 'pointer-events-none'
          }`}
        >
          <div className="mb-2.5 sm:mb-3.5 pl-2.5">
            <div className="font-luxury text-[14px] sm:text-[16px] text-white/95 leading-none tracking-[0.02em]">
              Valence
            </div>
            <div className="text-[9px] sm:text-[10px] font-mono uppercase tracking-[0.22em] text-[#7D8596] mt-1">
              Chapters
            </div>
          </div>

          <nav className="flex flex-col gap-0.5 sm:gap-1" aria-label="Jump to walkthrough chapter">
            {FILM_STORYBOARD.map((ch, idx) => {
              const isActive = idx === activeChapterIdx;

              return (
                <button
                  key={ch.id}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    handleSelectChapter(ch);
                  }}
                  className={`group relative flex items-center gap-2 sm:gap-2.5 pl-2.5 pr-2 py-1.5 sm:py-2 rounded-lg text-left transition-all duration-200 cursor-pointer focus:outline-none ${
                    isActive
                      ? 'text-white bg-white/[0.06]'
                      : 'text-[#8E96A6] hover:text-white hover:bg-white/[0.03]'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-[2px] h-3.5 sm:h-4 rounded-full shrink-0 transition-all duration-300 ${
                      isActive
                        ? 'bg-emerald-400 shadow-[0_0_10px_rgba(16,185,129,0.75)]'
                        : 'bg-white/15 group-hover:bg-white/40'
                    }`}
                  />
                  <span
                    className={`text-[9.5px] sm:text-[10.5px] font-mono tabular-nums shrink-0 transition-colors ${
                      isActive ? 'text-emerald-400' : 'text-[#5E6676] group-hover:text-[#9BA3B2]'
                    }`}
                  >
                    {ch.index}
                  </span>
                  <span className="text-[11px] sm:text-[12.5px] font-medium tracking-[0.01em] truncate">
                    {ch.label}
                  </span>

                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="absolute bottom-0 left-2.5 right-2 h-[1px] bg-white/[0.08] overflow-hidden rounded-full"
                    >
                      <span
                        ref={chapterProgressRef}
                        style={{ transform: 'scaleX(0)', transformOrigin: 'left center', willChange: 'transform' }}
                        className="block w-full h-full bg-emerald-400/80"
                      />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </motion.aside>

      {/* Layer 4: Exact Landing Page Editorial Layout — Brand Lockup stays locked in place from Film Closing Pitch into Landing Page */}
      <div
        className={`relative z-40 min-h-[100dvh] flex flex-col ${
          isWatchingFilm ? 'pointer-events-none select-none' : 'pointer-events-auto'
        }`}
      >
        <main className="relative flex-1 flex flex-col items-center justify-center px-5 sm:px-6 md:px-10 py-10 sm:py-12 max-w-4xl mx-auto w-full">
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{
              opacity: brandLockupVisible ? 1 : 0,
              y: 0,
            }}
            transition={{
              duration: prefersReducedMotion ? 0.18 : isInClosingPitch ? 1.25 : 0.65,
              delay: !prefersReducedMotion && isInClosingPitch ? 0.35 : 0,
              ease: LUXURY_EASE,
            }}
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
            aria-hidden={isWatchingFilm}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{
              opacity: isWatchingFilm ? 0 : 1,
              y: isWatchingFilm && !prefersReducedMotion ? 14 : 0,
              scale: isWatchingFilm && !prefersReducedMotion ? 0.985 : 1,
            }}
            transition={{
              duration: prefersReducedMotion ? 0.16 : 0.48,
              delay: !isWatchingFilm && !prefersReducedMotion ? 0.04 : 0,
              ease: LUXURY_EASE,
            }}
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
                  transition={{ duration: 0.52, ease: LUXURY_EASE }}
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
                    tabIndex={isWatchingFilm ? -1 : 0}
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

          {/* Luxury Get Started & Watch Film CTAs */}
          <motion.div
            aria-hidden={isWatchingFilm}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 12 }}
            animate={{
              opacity: isWatchingFilm ? 0 : 1,
              y: isWatchingFilm && !prefersReducedMotion ? 16 : 0,
            }}
            transition={{
              duration: prefersReducedMotion ? 0.16 : 0.48,
              delay: !isWatchingFilm && !prefersReducedMotion ? 0.08 : 0,
              ease: LUXURY_EASE,
            }}
            className="mt-7 sm:mt-9 flex flex-col items-center gap-3.5"
          >
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                tabIndex={isWatchingFilm ? -1 : 0}
                onClick={onGetStarted}
                className="btn-luxury group inline-flex items-center gap-3 px-8 py-3.5 rounded-xl text-[14.5px] font-semibold tracking-[0.02em] whitespace-nowrap cursor-pointer"
              >
                <span>Get Started</span>
                <ArrowRight className="w-4 h-4 transition-transform duration-300 ease-out group-hover:translate-x-1" />
              </button>

              <button
                type="button"
                tabIndex={isWatchingFilm ? -1 : 0}
                onMouseEnter={warmFilmAssets}
                onPointerDown={warmFilmAssets}
                onFocus={warmFilmAssets}
                onClick={handleStartFilm}
                className="group inline-flex items-center gap-2.5 px-6 py-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.14] hover:border-white/[0.28] text-[14px] font-medium text-[#E5E7EB] hover:text-white tracking-[0.02em] whitespace-nowrap backdrop-blur-md transition-all duration-300 cursor-pointer"
              >
                <span className="w-5 h-5 rounded-full bg-white/[0.09] group-hover:bg-emerald-500/20 border border-white/[0.15] group-hover:border-emerald-400/50 flex items-center justify-center transition-colors">
                  <Play className="w-2.5 h-2.5 fill-current ml-0.5 text-white group-hover:text-emerald-300" />
                </span>
                <span>Watch Film</span>
                <span className="text-[11px] font-mono tabular-nums text-[#8A92A2] group-hover:text-[#C8CFD9]">
                  3:02
                </span>
              </button>
            </div>

            <button
              type="button"
              tabIndex={isWatchingFilm ? -1 : 0}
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

        <motion.footer
          aria-hidden={isWatchingFilm}
          initial={false}
          animate={{ opacity: isWatchingFilm ? 0 : 1 }}
          transition={{ duration: transitionDuration, ease: LUXURY_EASE }}
          className="relative py-4 px-5 text-center text-[11.5px] text-[#666E7E] shrink-0"
        >
          Valence Assurance Harness · Precision Evaluation for Production AI Agents
        </motion.footer>
      </div>

      {/* Layer 5: Top-right contrast scrim + Back left-arrow & Get Started action pair */}
      <motion.div
        aria-hidden="true"
        initial={false}
        animate={{ opacity: isWatchingFilm ? 1 : 0 }}
        transition={{ duration: transitionDuration, ease: LUXURY_EASE }}
        className="pointer-events-none fixed top-0 right-0 w-72 h-28 sm:w-80 sm:h-32 z-[45]"
        style={{
          background:
            'radial-gradient(ellipse 85% 85% at 100% 0%, rgba(5,6,8,0.78) 0%, rgba(5,6,8,0.32) 55%, transparent 100%)',
        }}
      />

      <motion.div
        aria-hidden={!isWatchingFilm}
        initial={false}
        animate={{
          opacity: isWatchingFilm ? 1 : 0,
          y: isWatchingFilm || prefersReducedMotion ? 0 : -6,
        }}
        transition={{
          duration: prefersReducedMotion ? 0.15 : 0.42,
          delay: isWatchingFilm && !prefersReducedMotion ? 0.18 : 0,
          ease: LUXURY_EASE,
        }}
        style={{
          paddingTop: 'env(safe-area-inset-top)',
          paddingRight: 'env(safe-area-inset-right)',
        }}
        className={`fixed top-4 right-4 sm:top-6 sm:right-6 z-50 flex items-center gap-2.5 ${
          isWatchingFilm ? 'pointer-events-auto' : 'pointer-events-none'
        }`}
      >
        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            handleExitFilm();
          }}
          aria-label="Back to landing page"
          title="Back"
          className="inline-flex items-center justify-center w-11 h-11 sm:w-10 sm:h-10 rounded-xl bg-[#090A0D]/80 hover:bg-white/[0.14] border border-white/[0.16] hover:border-white/[0.32] text-[#F5F7FA] transition-all duration-200 focus:outline-none cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          tabIndex={-1}
          onClick={(e) => {
            e.currentTarget.blur();
            handleGetStartedFromFilm();
          }}
          className="btn-luxury group inline-flex items-center gap-2 px-4 sm:px-5 h-11 sm:h-10 rounded-xl text-[13px] sm:text-[13.5px] font-semibold tracking-[0.02em] whitespace-nowrap shrink-0 cursor-pointer focus:outline-none"
        >
          <span>Get Started</span>
          <ArrowRight className="w-3.5 h-3.5 transition-transform duration-200 ease-out group-hover:translate-x-0.5" />
        </button>
      </motion.div>
    </div>
  );
};
