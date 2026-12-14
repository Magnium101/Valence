import React, { useEffect, useState } from 'react';
import { Clock, X } from 'lucide-react';
import { subscribeRateLimit, type RateLimitEvent } from '../lib/api';

export const RateLimitBanner: React.FC = () => {
  const [active, setActive] = useState<{
    message: string;
    totalSeconds: number;
    remainingSeconds: number;
  } | null>(null);

  useEffect(() => {
    return subscribeRateLimit((evt: RateLimitEvent) => {
      const secs = Math.max(1, Math.round(evt.retryAfterSeconds));
      setActive((prev) => {
        const nextRemaining = prev ? Math.max(prev.remainingSeconds, secs) : secs;
        return {
          message: evt.message,
          totalSeconds: Math.max(prev?.totalSeconds ?? secs, nextRemaining),
          remainingSeconds: nextRemaining,
        };
      });
    });
  }, []);

  useEffect(() => {
    if (!active) return;
    if (active.remainingSeconds <= 0) {
      setActive(null);
      return;
    }
    const timer = window.setInterval(() => {
      setActive((prev) => {
        if (!prev) return null;
        if (prev.remainingSeconds <= 1) return null;
        return { ...prev, remainingSeconds: prev.remainingSeconds - 1 };
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [Boolean(active)]);

  if (!active || active.remainingSeconds <= 0) return null;

  const progressPct = Math.max(
    0,
    Math.min(100, (active.remainingSeconds / Math.max(1, active.totalSeconds)) * 100)
  );

  const mins = Math.floor(active.remainingSeconds / 60);
  const secs = active.remainingSeconds % 60;
  const formattedCountdown =
    mins > 0 ? `${mins}m ${String(secs).padStart(2, '0')}s` : `${secs}s`;

  return (
    <div
      role="alert"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-5 sm:bottom-5 z-50 sm:max-w-md rounded-2xl bg-[#161314]/95 border border-amber-400/30 shadow-2xl backdrop-blur-md overflow-hidden no-print"
    >
      <div className="px-4 py-3.5 flex items-start gap-3">
        <div className="w-8 h-8 rounded-lg bg-amber-400/12 border border-amber-400/25 flex items-center justify-center shrink-0 mt-0.5">
          <Clock className="w-4 h-4 text-amber-300" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[12.5px] font-semibold text-amber-200">
              Rate Limit Cooldown
            </span>
            <span className="font-mono text-[12px] font-semibold text-white tabular-nums px-2 py-0.5 rounded-md bg-white/[0.08] border border-white/[0.1]">
              {formattedCountdown}
            </span>
          </div>
          <p className="text-[12px] text-[#D1D5DB] mt-1 leading-relaxed">
            You have temporarily reached your request limit. Please wait{' '}
            <span className="font-mono text-white font-semibold tabular-nums">
              {formattedCountdown}
            </span>{' '}
            before retrying.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setActive(null)}
          aria-label="Dismiss cooldown notice"
          className="p-1 rounded-md text-[#8E96A5] hover:text-white hover:bg-white/[0.06] shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
      <div className="h-[2px] w-full bg-white/[0.06]">
        <div
          className="h-full bg-amber-400/80 transition-all duration-1000 ease-linear"
          style={{ width: `${progressPct}%` }}
        />
      </div>
    </div>
  );
};
