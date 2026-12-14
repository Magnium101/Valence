import React, { useEffect, useRef, useState } from 'react';
import { Download, Film, X } from 'lucide-react';
import filmPosterUrl from '../assets/images/valence_hero_core_1797230827066.jpg';

export const VALENCE_FILM_URL = '/media/valence-showcase.mp4';
const FILM_POSTER_URL = filmPosterUrl;

const FILM_CHAPTERS = [
  { index: '01', label: 'Overview', time: 0 },
  { index: '02', label: 'Live Workspace', time: 6.75 },
  { index: '03', label: 'Trace Synthesis', time: 19.92 },
  { index: '04', label: 'AI Judge', time: 31.18 },
  { index: '05', label: 'Live Team', time: 42.31 },
  { index: '06', label: 'Release', time: 55.11 },
];

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

interface LuxuryFilmModalProps {
  open: boolean;
  onClose: () => void;
}

export const LuxuryFilmModal: React.FC<LuxuryFilmModalProps> = ({ open, onClose }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open && videoRef.current) {
      videoRef.current.pause();
    }
  }, [open]);

  if (!open) return null;

  const activeChapterIdx = FILM_CHAPTERS.reduce((acc, ch, idx) => {
    return currentTime >= ch.time - 0.15 ? idx : acc;
  }, 0);

  const handleSeek = (timeSec: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = timeSec;
    el.play().catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-[#050608]/92 backdrop-blur-xl"
      role="dialog"
      aria-modal="true"
      aria-label="Valence Brand Film"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="relative w-full max-w-5xl rounded-2xl bg-[#0B0C10] border border-white/[0.11] shadow-[0_32px_90px_-24px_rgba(0,0,0,0.95)] overflow-hidden">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4 px-5 sm:px-6 py-3.5 border-b border-white/[0.08] bg-[#0D0F14]/90">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-luxury text-[16px] text-white tracking-[0.02em]">Valence</span>
                <span className="text-[11px] font-mono uppercase tracking-[0.18em] text-[#8E96A6]">
                  · Brand Film · 1080p
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href={VALENCE_FILM_URL}
              download="Valence-Brand-Film-1080p.mp4"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.07] hover:bg-white/[0.13] border border-white/[0.12] text-[12px] font-medium text-[#E4E7EE] hover:text-white transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download MP4</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close brand film"
              className="p-1.5 rounded-lg text-[#9BA3B2] hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 16:9 Cinema Stage */}
        <div className="relative bg-black aspect-video w-full">
          <video
            ref={videoRef}
            src={VALENCE_FILM_URL}
            poster={FILM_POSTER_URL}
            controls
            autoPlay
            playsInline
            preload="metadata"
            onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
            className="w-full h-full object-contain bg-black"
          />
        </div>

        {/* Interactive Chapter Rail */}
        <div className="px-4 sm:px-6 py-3.5 border-t border-white/[0.07] bg-[#0B0C10]">
          <div className="flex items-center gap-2 mb-2 text-[10.5px] font-mono uppercase tracking-[0.2em] text-[#7A8294]">
            <Film className="w-3 h-3 text-emerald-400" />
            <span>Chapters</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {FILM_CHAPTERS.map((ch, idx) => {
              const isActive = idx === activeChapterIdx;
              return (
                <button
                  key={ch.index}
                  type="button"
                  onClick={() => handleSeek(ch.time)}
                  className={`text-left px-3 py-2 rounded-lg border transition-all cursor-pointer ${
                    isActive
                      ? 'bg-emerald-500/[0.09] border-emerald-500/45 text-white'
                      : 'bg-white/[0.02] border-white/[0.06] text-[#9BA3B2] hover:bg-white/[0.05] hover:border-white/[0.14] hover:text-white'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-mono tabular-nums">
                    <span className={isActive ? 'text-emerald-400' : 'text-[#6D7586]'}>{ch.index}</span>
                    <span className="text-[#6D7586]">{formatTime(ch.time)}</span>
                  </div>
                  <div className="text-[12px] font-medium truncate mt-0.5">{ch.label}</div>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
