import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Film, Pause, Play, Volume2, VolumeX, X } from 'lucide-react';
import {
  FILM_STORYBOARD,
  WALKTHROUGH_AUDIO_URL,
  WALKTHROUGH_TOTAL_SEC,
} from '../data/filmStoryboard';
import {
  getCachedMediaBlobUrl,
  getReadyMediaBlobUrl,
  releaseMediaBlobUrl,
} from '../lib/browserCache';
import type { ValenceWalkthroughFilmHandle } from './ValenceWalkthroughFilm';

const LazyValenceWalkthroughFilm = lazy(() =>
  import('./ValenceWalkthroughFilm').then((m) => ({ default: m.ValenceWalkthroughFilm }))
);

export const VALENCE_FILM_URL = '/media/valence-showcase.mp4';

function formatTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface LuxuryFilmModalProps {
  open: boolean;
  onClose: () => void;
}

export const LuxuryFilmModal: React.FC<LuxuryFilmModalProps> = ({ open, onClose }) => {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const filmRef = useRef<ValenceWalkthroughFilmHandle | null>(null);
  const scrubberFillRef = useRef<HTMLDivElement | null>(null);
  const cachedBlobUrlRef = useRef<string | null>(null);
  const holdsBlobLeaseRef = useRef(false);
  const pendingSeekSecRef = useRef<number | null>(null);

  // Only discrete changes trigger modal re-renders (1x/sec timecode + chapter switches instead of 60x/sec!)
  const [displaySecond, setDisplaySecond] = useState(0);
  const [activeChapterIdx, setActiveChapterIdx] = useState(0);
  const [duration, setDuration] = useState(WALKTHROUGH_TOTAL_SEC);
  const [isPlaying, setIsPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const mutedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const flushPendingSeekAndPlay = useCallback((el: HTMLAudioElement) => {
    if (pendingSeekSecRef.current !== null && el.readyState >= 1) {
      const target = pendingSeekSecRef.current;
      pendingSeekSecRef.current = null;
      try {
        el.currentTime = target;
      } catch {
        // Ignore transient seek range errors
      }
      filmRef.current?.syncToTime(target);
      if (el.paused) {
        el.play().catch(() => {});
      }
    }
  }, []);

  useEffect(() => {
    if (!open) {
      pendingSeekSecRef.current = null;
      const el = audioRef.current;
      if (el) {
        el.pause();
        el.currentTime = 0;
        el.removeAttribute('src');
        el.load();
      }
      cachedBlobUrlRef.current = null;
      if (holdsBlobLeaseRef.current) {
        holdsBlobLeaseRef.current = false;
        releaseMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
      }
      setIsPlaying(false);
      setDisplaySecond(0);
      setActiveChapterIdx(0);
      return;
    }

    let cancelled = false;
    pendingSeekSecRef.current = null;

    const el = audioRef.current;
    const readyBlob = getReadyMediaBlobUrl(WALKTHROUGH_AUDIO_URL);

    // Start immediately using an already-ready local Blob URL or the server range-streaming URL
    if (el) {
      const initialSrc = readyBlob || WALKTHROUGH_AUDIO_URL;
      if (el.getAttribute('src') !== initialSrc) {
        el.src = initialSrc;
      }
      el.currentTime = 0;
      el.muted = mutedRef.current;
      el.play().catch(() => {});
    }

    // Warm Cache Storage in background (never hot-swap el.src while already playing!)
    void getCachedMediaBlobUrl(WALKTHROUGH_AUDIO_URL).then((blobUrl) => {
      if (cancelled) {
        if (blobUrl.startsWith('blob:')) releaseMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
        return;
      }
      if (blobUrl.startsWith('blob:')) {
        holdsBlobLeaseRef.current = true;
        cachedBlobUrlRef.current = blobUrl;
      }
    });

    return () => {
      cancelled = true;
      pendingSeekSecRef.current = null;
      const audioEl = audioRef.current;
      if (audioEl) {
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      }
      cachedBlobUrlRef.current = null;
      if (holdsBlobLeaseRef.current) {
        holdsBlobLeaseRef.current = false;
        releaseMediaBlobUrl(WALKTHROUGH_AUDIO_URL);
      }
    };
  }, [open]);

  const togglePlay = useCallback(() => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      if (el.ended) el.currentTime = 0;
      el.play().catch(() => {});
    } else {
      el.pause();
    }
  }, []);

  const toggleMute = useCallback(() => {
    const el = audioRef.current;
    setMuted((prev) => {
      const next = !prev;
      mutedRef.current = next;
      if (el) el.muted = next;
      return next;
    });
  }, []);

  const handleSeek = useCallback(
    (timeSec: number) => {
      const el = audioRef.current;
      const clamped = Math.max(0, Math.min(duration, timeSec));
      filmRef.current?.syncToTime(clamped);

      if (!el) return;

      if (!el.getAttribute('src')) {
        el.src = cachedBlobUrlRef.current || WALKTHROUGH_AUDIO_URL;
        pendingSeekSecRef.current = clamped;
        el.load();
        return;
      }

      if (el.readyState < 1) {
        pendingSeekSecRef.current = clamped;
        return;
      }

      pendingSeekSecRef.current = null;
      try {
        el.currentTime = clamped;
      } catch {
        pendingSeekSecRef.current = clamped;
      }

      if (el.paused || el.ended) {
        el.play().catch(() => {});
      }
      filmRef.current?.syncToTime(clamped);
    },
    [duration]
  );

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] h-[100dvh] w-full flex items-center justify-center p-2 sm:p-4 bg-[#050608]/95 overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Valence Interactive Walkthrough Film"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <audio
        ref={audioRef}
        preload="auto"
        onLoadedMetadata={(e) => {
          if (Number.isFinite(e.currentTarget.duration) && e.currentTarget.duration > 0) {
            setDuration(e.currentTarget.duration);
          }
          flushPendingSeekAndPlay(e.currentTarget);
        }}
        onCanPlay={(e) => flushPendingSeekAndPlay(e.currentTarget)}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => setIsPlaying(false)}
        onError={(e) => {
          const el = e.currentTarget;
          const curr = el.getAttribute('src') || '';
          if (curr.startsWith('blob:')) {
            cachedBlobUrlRef.current = null;
            el.src = WALKTHROUGH_AUDIO_URL;
            el.load();
          }
        }}
        className="hidden"
      />

      <div className="relative w-full max-w-6xl h-full max-h-[calc(100dvh-1rem)] sm:max-h-[calc(100dvh-2rem)] flex flex-col rounded-2xl bg-[#0B0C10] border border-white/[0.11] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)] overflow-hidden">
        {/* Compact Top Bar */}
        <div className="shrink-0 flex items-center justify-between gap-3 px-3.5 sm:px-5 py-2.5 border-b border-white/[0.08] bg-[#0D0F14]/95">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-luxury text-[15px] sm:text-[16px] text-white tracking-[0.02em] whitespace-nowrap">
              Valence
            </span>
            <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#8E96A6] truncate">
              · Guided Walkthrough <span className="hidden sm:inline">· Live Interface</span>
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <a
              href={VALENCE_FILM_URL}
              download="Valence-Walkthrough-Film-1080p.mp4"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-[12px] font-medium text-[#E4E7EE] hover:text-white whitespace-nowrap transition-colors"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>Download MP4</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close brand film"
              className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#9BA3B2] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Flexible Live Real-Interface Cinema Stage */}
        <div className="relative flex-1 min-h-0 w-full bg-[#050608] overflow-hidden">
          <Suspense fallback={<div className="w-full h-full bg-[#07080B]" />}>
            <LazyValenceWalkthroughFilm
              ref={filmRef}
              audioRef={audioRef}
              durationSec={duration}
              scrubberFillRef={scrubberFillRef}
              onChapterChange={setActiveChapterIdx}
              onSecondChange={setDisplaySecond}
            />
          </Suspense>
        </div>

        {/* Sleek Playback Scrubber Bar (GPU scaleX fill, 0 layout reflow at 60fps) */}
        <div className="shrink-0 flex items-center gap-3 px-3.5 sm:px-5 py-2 border-t border-white/[0.07] bg-[#0D0F14]">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Pause walkthrough' : 'Play walkthrough'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white transition-colors cursor-pointer shrink-0"
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current ml-0.5" />}
          </button>

          <span className="text-[11px] font-mono tabular-nums text-[#C8CFD9] shrink-0">
            {formatTime(displaySecond)}
          </span>

          <div
            role="slider"
            aria-label="Seek film timeline"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={displaySecond}
            tabIndex={0}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
              handleSeek(ratio * duration);
            }}
            className="relative flex-1 h-5 flex items-center cursor-pointer group"
          >
            <div className="w-full h-1.5 rounded-full bg-white/[0.10] overflow-hidden">
              <div
                ref={scrubberFillRef}
                style={{ transform: 'scaleX(0)', transformOrigin: 'left center', willChange: 'transform' }}
                className="w-full h-full bg-emerald-400 rounded-full"
              />
            </div>
          </div>

          <span className="text-[11px] font-mono tabular-nums text-[#7A8294] shrink-0">
            {formatTime(duration)}
          </span>

          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-[#9BA3B2] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
          </button>
        </div>

        {/* Compact 10-Chapter Interactive Navigation Rail */}
        <div className="shrink-0 px-3 sm:px-5 py-2 border-t border-white/[0.07] bg-[#0B0C10]">
          <div className="flex items-center gap-1.5 mb-1.5 text-[10px] font-mono uppercase tracking-[0.18em] text-[#7A8294]">
            <Film className="w-3 h-3 text-emerald-400 shrink-0" />
            <span>Walkthrough Chapters</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
            {FILM_STORYBOARD.map((ch, idx) => {
              const isActive = idx === activeChapterIdx;
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => handleSeek(ch.startSec + 0.05)}
                  className={`flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-lg border transition-all cursor-pointer min-w-0 ${
                    isActive
                      ? 'bg-emerald-500/[0.10] border-emerald-500/45 text-white'
                      : 'bg-white/[0.02] border-white/[0.06] text-[#9BA3B2] hover:bg-white/[0.05] hover:border-white/[0.14] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[10px] font-mono tabular-nums shrink-0 ${
                        isActive ? 'text-emerald-400' : 'text-[#6D7586]'
                      }`}
                    >
                      {ch.index}
                    </span>
                    <span className="text-[11px] font-medium truncate">{ch.label}</span>
                  </span>
                  <span className="text-[10px] font-mono tabular-nums text-[#6D7586] shrink-0 hidden md:inline">
                    {formatTime(ch.startSec)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
