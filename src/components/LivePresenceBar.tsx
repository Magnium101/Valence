import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, History } from 'lucide-react';
import { MAX_REVERTIBLE_CHANGES } from '../lib/firestoreRepo';
import {
  SECTION_LABELS,
  type NavSection,
  type ProjectPresence,
  type ProjectRole,
} from '../types/assurance';

interface LivePresenceBarProps {
  presenceList: ProjectPresence[];
  currentUserId: string;
  currentUserDisplayName?: string;
  currentUserEmail?: string;
  activeSection?: NavSection;
  userRole: ProjectRole | null;
  projectName?: string;
  revertibleCount?: number;
  onOpenTimeline?: () => void;
}

const PRESENCE_STALE_MS = 95_000;

function getInitials(name: string): string {
  const parts = (name || 'TM').trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || 'TM').slice(0, 2).toUpperCase();
}

const AVATAR_RING_TONES = [
  'bg-emerald-500/20 text-emerald-200 border-emerald-400/45',
  'bg-sky-500/20 text-sky-200 border-sky-400/45',
  'bg-violet-500/20 text-violet-200 border-violet-400/45',
  'bg-amber-500/20 text-amber-200 border-amber-400/45',
];

function toneForUid(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return AVATAR_RING_TONES[hash % AVATAR_RING_TONES.length];
}

export const LivePresenceBar: React.FC<LivePresenceBarProps> = ({
  presenceList,
  currentUserId,
  currentUserDisplayName,
  currentUserEmail,
  activeSection = 'dashboard',
  userRole,
  projectName,
  revertibleCount = 0,
  onOpenTimeline,
}) => {
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (presenceList.length === 0) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => setNowMs(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, [presenceList.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const activeUsers = useMemo(() => {
    const fresh = presenceList.filter((p) => {
      const ts = Date.parse(p.lastSeenAt);
      if (Number.isNaN(ts)) return false;
      return nowMs - ts <= PRESENCE_STALE_MS;
    });

    const hasSelf = fresh.some((p) => p.uid === currentUserId);
    const combined: ProjectPresence[] = hasSelf
      ? fresh
      : [
          ...fresh,
          {
            uid: currentUserId,
            projectId: '',
            displayName: currentUserDisplayName?.trim() || 'You',
            email: currentUserEmail || '',
            role: userRole ?? 'owner',
            activeSection,
            lastSeenAt: new Date(nowMs).toISOString(),
          },
        ];

    return combined.sort((a, b) => {
      if (a.uid === currentUserId) return 1;
      if (b.uid === currentUserId) return -1;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [
    presenceList,
    currentUserId,
    currentUserDisplayName,
    currentUserEmail,
    userRole,
    activeSection,
    nowMs,
  ]);

  const liveCount = activeUsers.length;

  return (
    <div ref={containerRef} className="relative flex items-center gap-2 shrink-0">
      {userRole === 'viewer' && (
        <span
          title="You have read-only Viewer access to this shared project"
          className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11.5px] font-medium text-[#9BA3B2] whitespace-nowrap"
        >
          <Eye className="w-3 h-3" />
          <span>View-only</span>
        </span>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        title={`${liveCount} ${liveCount === 1 ? 'member' : 'members'} live in ${projectName || 'this project'}`}
        className={`group inline-flex items-center gap-2.5 h-9 pl-3 pr-2.5 rounded-full bg-gradient-to-b from-[#171C22] to-[#111419] border transition-all duration-200 shadow-[inset_0_1px_0_rgba(255,255,255,0.07)] cursor-pointer ${
          open
            ? 'border-emerald-400/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_20px_-4px_rgba(52,211,153,0.35)]'
            : 'border-emerald-400/20 hover:border-emerald-400/40 hover:shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_0_18px_-6px_rgba(52,211,153,0.3)]'
        }`}
      >
        {/* Layered Live Emerald Beacon */}
        <span className="relative flex h-2.5 w-2.5 shrink-0 items-center justify-center" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400/55 animate-ping motion-reduce:animate-none" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
        </span>

        {/* Overlapping Active Member Avatars */}
        <div className="flex items-center -space-x-1.5">
          {activeUsers.slice(0, 3).map((mate) => (
            <span
              key={mate.uid}
              className={`w-[22px] h-[22px] rounded-full border text-[9.5px] font-semibold flex items-center justify-center ring-2 ring-[#12151B] ${toneForUid(
                mate.uid
              )}`}
            >
              {getInitials(mate.displayName)}
            </span>
          ))}
          {liveCount > 3 && (
            <span className="w-[22px] h-[22px] rounded-full bg-white/[0.10] border border-white/15 text-[9.5px] font-mono tabular-nums text-white flex items-center justify-center ring-2 ring-[#12151B]">
              +{liveCount - 3}
            </span>
          )}
        </div>

        <span className="hidden lg:inline-flex items-center gap-1.5 text-[12px] font-medium text-[#E4E9F0] whitespace-nowrap">
          <span className="h-3 w-px bg-white/[0.10]" aria-hidden="true" />
          <span className="font-mono tabular-nums text-emerald-300 font-semibold">
            {liveCount}
          </span>
          <span className="text-[#9BA3B2] group-hover:text-[#D1D6DF] transition-colors">live</span>
        </span>

        <ChevronDown
          className={`w-3.5 h-3.5 text-[#7E8696] group-hover:text-[#C8CFD9] transition-transform duration-200 ${
            open ? 'rotate-180 text-emerald-300' : ''
          }`}
        />
      </button>

      {open && activeUsers.length > 0 && (
        <div className="absolute right-0 top-12 w-[316px] rounded-2xl bg-[#101318]/95 backdrop-blur-xl border border-white/[0.11] shadow-[0_24px_64px_-16px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.06)] z-50 overflow-hidden">
          {/* Subtle top emerald sheen */}
          <div
            className="h-px w-full bg-gradient-to-r from-transparent via-emerald-400/55 to-transparent"
            aria-hidden="true"
          />

          {/* Popover Header */}
          <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between gap-2 bg-gradient-to-b from-emerald-500/[0.05] to-transparent">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="relative flex h-2 w-2 shrink-0 items-center justify-center" aria-hidden="true">
                  <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400/50 animate-ping motion-reduce:animate-none" />
                  <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                </span>
                <span className="text-[12.5px] font-semibold text-white tracking-[-0.01em]">
                  Active in Project
                </span>
              </div>
              {projectName && (
                <p className="text-[11px] text-[#7E8696] truncate mt-0.5 pl-4">
                  {projectName}
                </p>
              )}
            </div>
            <span className="text-[11px] font-mono tabular-nums text-emerald-300/90 shrink-0">
              {activeUsers.length} online
            </span>
          </div>

          {/* Teammate List */}
          <div className="divide-y divide-white/[0.05] max-h-64 overflow-y-auto">
            {activeUsers.map((mate) => {
              const isSelf = mate.uid === currentUserId;
              return (
                <div
                  key={mate.uid}
                  className="px-4 py-2.5 flex items-center justify-between gap-2.5 hover:bg-white/[0.025] transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <span
                        className={`w-8 h-8 rounded-full border text-[10.5px] font-semibold flex items-center justify-center ${toneForUid(
                          mate.uid
                        )}`}
                      >
                        {getInitials(mate.displayName)}
                      </span>
                      <span
                        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-[#101318] shadow-[0_0_6px_rgba(52,211,153,0.8)]"
                        aria-hidden="true"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-white truncate">
                        {mate.displayName}{' '}
                        {isSelf && <span className="text-[#7E8696] font-normal">(you)</span>}
                      </div>
                      <div className="text-[11px] text-[#8E96A5] truncate">
                        Viewing {SECTION_LABELS[mate.activeSection] ?? mate.activeSection}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-[#7E8696] capitalize shrink-0">
                    {mate.role}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Activity Timeline Shortcut Footer */}
          {onOpenTimeline && (
            <div className="p-2 border-t border-white/[0.06] bg-white/[0.015]">
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenTimeline();
                }}
                className="w-full px-3 py-2 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.07] hover:border-white/[0.14] flex items-center justify-between gap-2 text-[12px] font-medium text-[#E5E8EE] transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <History className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Activity Timeline</span>
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-mono tabular-nums text-[#9BA3B2]">
                  <span className="text-emerald-400">
                    {revertibleCount}/{MAX_REVERTIBLE_CHANGES}
                  </span>
                  <ChevronRight className="w-3.5 h-3.5 text-[#7E8696]" />
                </span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
