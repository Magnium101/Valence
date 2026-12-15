import React, { useEffect, useRef } from 'react';

interface AnimatedNumberProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  resetKey?: string | number;
  className?: string;
  disableAnimation?: boolean;
}

function formatNumber(val: number, decimals: number): string {
  return decimals > 0 ? val.toFixed(decimals) : String(Math.round(val));
}

/**
 * Zero-re-render numeric counter: animates textContent directly via ref inside rAF
 * instead of calling React setState 60 times per second across every KPI card.
 */
export const AnimatedNumber: React.FC<AnimatedNumberProps> = React.memo(({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  durationMs = 680,
  resetKey,
  className = '',
  disableAnimation = false,
}) => {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const valueRef = useRef<HTMLSpanElement | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const node = valueRef.current;
    if (!node) return;

    const prefersReduced =
      disableAnimation ||
      durationMs <= 0 ||
      (typeof window !== 'undefined' &&
        window.matchMedia &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches);

    if (prefersReduced) {
      node.textContent = formatNumber(safeTarget, decimals);
      return;
    }

    const startTime = performance.now();
    let lastRendered = '';

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      // Ease-out cubic for quiet luxury deceleration
      const eased = 1 - Math.pow(1 - progress, 3);
      const nextText = formatNumber(safeTarget * eased, decimals);

      if (nextText !== lastRendered) {
        node.textContent = nextText;
        lastRendered = nextText;
      }

      if (progress < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        node.textContent = formatNumber(safeTarget, decimals);
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [safeTarget, decimals, durationMs, resetKey, disableAnimation]);

  return (
    <span className={`tabular-nums ${className}`}>
      {prefix}
      <span ref={valueRef}>{formatNumber(safeTarget, decimals)}</span>
      {suffix}
    </span>
  );
});

AnimatedNumber.displayName = 'AnimatedNumber';
