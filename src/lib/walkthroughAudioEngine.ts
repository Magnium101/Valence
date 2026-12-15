import { fetchCachedMediaBuffer } from './browserCache';
import { WALKTHROUGH_TOTAL_SEC } from '../data/filmStoryboard';

export type FilmClockEventType =
  | 'play'
  | 'playing'
  | 'pause'
  | 'ended'
  | 'seeked'
  | 'canplay'
  | 'loadedmetadata'
  | 'timeupdate';

export interface FilmPlaybackClock {
  readonly currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly ended: boolean;
  readonly muted: boolean;
  addEventListener: (type: FilmClockEventType, listener: () => void) => void;
  removeEventListener: (type: FilmClockEventType, listener: () => void) => void;
}

/**
 * Pure Web Audio API + Monotonic Wall-Clock Film Playback Engine.
 *
 * Immune to browser download managers (IDM, ADM, etc.) and external media interceptors because:
 *  1. Zero <audio> or <video> DOM elements are mounted anywhere in the document.
 *  2. Audio bytes are fetched as opaque application/octet-stream via Fetch + Cache Storage.
 *  3. Playback timeline runs on a monotonic performance.now() clock synchronized with Web Audio
 *     AudioBufferSourceNode, so seeking is instant (<1ms) and external dialogs/focus changes
 *     can never pause, stall, or break the walkthrough film.
 */
export class WalkthroughAudioEngine implements FilmPlaybackClock {
  private readonly url: string;
  private readonly listeners = new Map<FilmClockEventType, Set<() => void>>();

  private ctx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private loadPromise: Promise<void> | null = null;

  private _duration = WALKTHROUGH_TOTAL_SEC;
  private _paused = true;
  private _ended = false;
  private _muted = false;
  private _volume = 1;

  // Monotonic timeline state (independent of browser media-element stalls)
  private offsetSec = 0;
  private startedWallMs = 0;
  private endTimerId: number | null = null;
  private disposed = false;

  constructor(url: string, initialDuration = WALKTHROUGH_TOTAL_SEC) {
    this.url = url;
    this._duration = initialDuration;
    this.handleRecoveryInteraction = this.handleRecoveryInteraction.bind(this);
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', this.handleRecoveryInteraction, { passive: true });
      window.addEventListener('visibilitychange', this.handleRecoveryInteraction);
      window.addEventListener('focus', this.handleRecoveryInteraction);
    }
  }

  get duration(): number {
    return this._duration;
  }

  get paused(): boolean {
    return this._paused;
  }

  get ended(): boolean {
    return this._ended;
  }

  get muted(): boolean {
    return this._muted;
  }

  get currentTime(): number {
    if (this._ended) return this._duration;
    if (this._paused) return this.offsetSec;
    const elapsed = Math.max(0, (performance.now() - this.startedWallMs) / 1000);
    const live = this.offsetSec + elapsed;
    if (live >= this._duration) {
      this.finishPlayback();
      return this._duration;
    }
    return live;
  }

  addEventListener(type: FilmClockEventType, listener: () => void): void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(listener);
  }

  removeEventListener(type: FilmClockEventType, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  private emit(type: FilmClockEventType): void {
    const set = this.listeners.get(type);
    if (!set || set.size === 0) return;
    set.forEach((fn) => {
      try {
        fn();
      } catch {
        // Isolate listener failures
      }
    });
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed || typeof window === 'undefined') return null;
    if (this.ctx && this.ctx.state !== 'closed') {
      return this.ctx;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      const ctx = new AudioCtx();
      const gain = ctx.createGain();
      gain.gain.value = this._muted ? 0 : this._volume;
      gain.connect(ctx.destination);
      this.ctx = ctx;
      this.gainNode = gain;
      return ctx;
    } catch {
      return null;
    }
  }

  /**
   * Pre-fetches and decodes the opaque binary track into Web Audio RAM on user intent.
   * Safe to call multiple times (singleflight).
   */
  preload(): Promise<void> {
    if (this.disposed) return Promise.resolve();
    if (this.buffer) return Promise.resolve();
    if (this.loadPromise) return this.loadPromise;

    this.loadPromise = (async () => {
      const raw = await fetchCachedMediaBuffer(this.url);
      if (!raw || this.disposed) return;

      const ctx = this.ensureContext();
      if (!ctx || this.disposed) return;

      try {
        // decodeAudioData detaches the passed ArrayBuffer, so pass a clean copy
        const decoded = await ctx.decodeAudioData(raw.slice(0));
        if (this.disposed) return;
        this.buffer = decoded;
        if (Number.isFinite(decoded.duration) && decoded.duration > 1) {
          this._duration = decoded.duration;
        }
        this.emit('loadedmetadata');
        this.emit('canplay');

        // If playback already started on the monotonic clock while decoding, attach live audio right at currentTime
        if (!this._paused && !this._ended) {
          this.startAudioNodeAt(this.currentTime);
        }
      } catch {
        // Even if browser lacks audio hardware/codec, the monotonic clock keeps the visual film running smoothly
      }
    })().finally(() => {
      this.loadPromise = null;
    });

    return this.loadPromise;
  }

  private stopAudioNode(): void {
    const src = this.source;
    this.source = null;
    if (!src) return;
    src.onended = null;
    try {
      src.stop();
    } catch {
      // Already stopped
    }
    try {
      src.disconnect();
    } catch {
      // Ignore disconnect errors
    }
  }

  private clearEndTimer(): void {
    if (this.endTimerId !== null) {
      window.clearTimeout(this.endTimerId);
      this.endTimerId = null;
    }
  }

  private scheduleEndTimer(): void {
    this.clearEndTimer();
    if (this._paused || this._ended || this.disposed) return;
    const remainingMs = Math.max(16, (this._duration - this.offsetSec) * 1000 + 25);
    this.endTimerId = window.setTimeout(() => {
      this.endTimerId = null;
      if (!this._paused && !this._ended) {
        this.finishPlayback();
      }
    }, remainingMs);
  }

  private finishPlayback(): void {
    if (this._ended) return;
    this.stopAudioNode();
    this.clearEndTimer();
    this._paused = true;
    this._ended = true;
    this.offsetSec = this._duration;
    this.emit('timeupdate');
    this.emit('ended');
  }

  private startAudioNodeAt(sec: number): void {
    this.stopAudioNode();
    if (this.disposed || this._paused || this._ended) return;
    const ctx = this.ensureContext();
    if (!ctx || !this.gainNode || !this.buffer) return;

    const clamped = Math.max(0, Math.min(this.buffer.duration - 0.02, sec));
    if (clamped >= this.buffer.duration - 0.02) return;

    try {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const gain = this.gainNode.gain;
      gain.cancelScheduledValues(ctx.currentTime);
      gain.setValueAtTime(this._muted ? 0 : this._volume, ctx.currentTime);

      const src = ctx.createBufferSource();
      src.buffer = this.buffer;
      src.connect(this.gainNode);
      src.start(0, clamped);
      this.source = src;
    } catch {
      // Non-fatal: visual clock continues smoothly
    }
  }

  private handleRecoveryInteraction(): void {
    if (this.disposed || this._paused || this._ended) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    const ctx = this.ctx;
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().then(() => {
        if (!this.disposed && !this._paused && !this._ended && this.buffer) {
          this.startAudioNodeAt(this.currentTime);
        }
      }).catch(() => {});
    }
  }

  async play(): Promise<void> {
    if (this.disposed) return;
    if (this._ended) {
      this.offsetSec = 0;
      this._ended = false;
    }

    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (!this._paused) {
      if (!this.source && this.buffer) {
        this.startAudioNodeAt(this.currentTime);
      }
      return;
    }

    this._paused = false;
    this._ended = false;
    this.startedWallMs = performance.now();
    this.scheduleEndTimer();

    if (this.buffer) {
      this.startAudioNodeAt(this.offsetSec);
    } else {
      void this.preload();
    }

    this.emit('play');
    this.emit('playing');
  }

  pause(): void {
    if (this._paused) return;
    this.offsetSec = this.currentTime;
    this._paused = true;
    this.stopAudioNode();
    this.clearEndTimer();
    this.emit('pause');
  }

  seek(targetSec: number, autoPlay = false): void {
    if (this.disposed) return;
    const clamped = Math.max(0, Math.min(this._duration, targetSec));
    const wasPlaying = !this._paused && !this._ended;
    const shouldPlay = autoPlay || wasPlaying;

    this.stopAudioNode();
    this.clearEndTimer();
    this.offsetSec = clamped;
    this._ended = clamped >= this._duration;

    if (shouldPlay && !this._ended) {
      this._paused = false;
      this.startedWallMs = performance.now();
      this.scheduleEndTimer();
      const ctx = this.ensureContext();
      if (ctx && ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      if (this.buffer) {
        this.startAudioNodeAt(clamped);
      } else {
        void this.preload();
      }
      this.emit('seeked');
      this.emit('play');
      this.emit('playing');
    } else {
      this._paused = true;
      this.emit('seeked');
    }
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    if (this.ctx && this.gainNode && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(muted ? 0 : this._volume, now);
    }
  }

  setVolume(volume: number): void {
    this._volume = Math.max(0, Math.min(1, volume));
    if (this.ctx && this.gainNode && this.ctx.state !== 'closed') {
      const now = this.ctx.currentTime;
      this.gainNode.gain.cancelScheduledValues(now);
      this.gainNode.gain.setValueAtTime(this._muted ? 0 : this._volume, now);
    }
  }

  fadeOut(durationMs: number): void {
    if (!this.ctx || !this.gainNode || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime;
      const gain = this.gainNode.gain;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(Math.max(0.0001, gain.value), now);
      gain.linearRampToValueAtTime(0.0001, now + Math.max(0.05, durationMs / 1000));
    } catch {
      // Ignore fade errors
    }
  }

  /**
   * Stops playback and releases decoded PCM AudioBuffer & AudioContext from RAM immediately.
   */
  releaseAudioMemory(): void {
    this.stopAudioNode();
    this.clearEndTimer();
    this._paused = true;
    this._ended = false;
    this.offsetSec = 0;
    this.buffer = null;
    this.loadPromise = null;
    if (this.ctx) {
      const oldCtx = this.ctx;
      this.ctx = null;
      this.gainNode = null;
      void oldCtx.close().catch(() => {});
    }
  }

  dispose(): void {
    this.disposed = true;
    if (typeof window !== 'undefined') {
      window.removeEventListener('pointerdown', this.handleRecoveryInteraction);
      window.removeEventListener('visibilitychange', this.handleRecoveryInteraction);
      window.removeEventListener('focus', this.handleRecoveryInteraction);
    }
    this.releaseAudioMemory();
    this.listeners.clear();
  }
}
