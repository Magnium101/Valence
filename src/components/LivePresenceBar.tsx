import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, Users } from 'lucide-react';
import {
  SECTION_LABELS,
  type ProjectPresence,
  type ProjectRole,
} from '../types/assurance';

interface LivePresenceBarProps {
  presenceList: ProjectPresence[];
  currentUserId: string;
  userRole: ProjectRole | null;
  projectName?: string;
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
  userRole,
  projectName,
}) => {
  const [open, setOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 20_000);
    return () => window.clearInterval(id);
  }, []);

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
    return presenceList
      .filter((p) => {
        const ts = Date.parse(p.lastSeenAt);
        if (Number.isNaN(ts)) return false;
        return nowMs - ts <= PRESENCE_STALE_MS;
      })
      .sort((a, b) => {
        if (a.uid === currentUserId) return 1;
        if (b.uid === currentUserId) return -1;
        return a.displayName.localeCompare(b.displayName);
      });
  }, [presenceList, currentUserId, nowMs]);

  const otherTeammates = activeUsers.filter((p) => p.uid !== currentUserId);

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

      {otherTeammates.length > 0 && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          title={`${otherTeammates.length} teammate${otherTeammates.length > 1 ? 's' : ''} live in ${projectName || 'this project'}`}
          className="inline-flex items-center gap-2 h-9 px-2.5 rounded-xl bg-[#14171B] hover:bg-[#191D23] border border-white/[0.08] transition-colors cursor-pointer"
        >
          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
          <div className="flex items-center -space-x-2">
            {otherTeammates.slice(0, 3).map((mate) => (
              <span
                key={mate.uid}
                className={`w-6 h-6 rounded-full border text-[10px] font-semibold flex items-center justify-center ring-2 ring-[#0B0C0E] ${toneForUid(
                  mate.uid
                )}`}
              >
                {getInitials(mate.displayName)}
              </span>
            ))}
            {otherTeammates.length > 3 && (
              <span className="w-6 h-6 rounded-full bg-white/[0.10] border border-white/15 text-[10px] font-mono text-white flex items-center justify-center ring-2 ring-[#0B0C0E]">
                +{otherTeammates.length - 3}
              </span>
            )}
          </div>
          <span className="hidden lg:inline text-[12px] text-[#C8CFD9] font-medium whitespace-nowrap">
            {otherTeammates.length} live
          </span>
        </button>
      )}

      {open && activeUsers.length > 0 && (
        <div className="absolute right-0 top-11 w-[290px] rounded-xl bg-[#13161B] border border-white/[0.11] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.85)] z-50 overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-white/[0.06] flex items-center justify-between text-[11.5px] text-[#9BA3B2]">
            <span className="inline-flex items-center gap-1.5 font-semibold text-white">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              Active in Project
            </span>
            <span className="font-mono tabular-nums">{activeUsers.length} online</span>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-64 overflow-y-auto">
            {activeUsers.map((mate) => {
              const isSelf = mate.uid === currentUserId;
              return (
                <div key={mate.uid} className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-7 h-7 rounded-full border text-[10.5px] font-semibold flex items-center justify-center shrink-0 ${toneForUid(
                        mate.uid
                      )}`}
                    >
                      {getInitials(mate.displayName)}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-medium text-white truncate">
                        {mate.displayName} {isSelf && <span className="text-[#7E8696]">(you)</span>}
                      </div>
                      <div className="text-[11px] text-[#8E96A5] truncate">
                        Viewing {SECTION_LABELS[mate.activeSection] ?? mate.activeSection}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] text-[#7E8696] capitalize shrink-0">{mate.role}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
