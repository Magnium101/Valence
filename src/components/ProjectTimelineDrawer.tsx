import React, { useState } from 'react';
import {
  Clock,
  History,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { MAX_REVERTIBLE_CHANGES } from '../lib/firestoreRepo';
import type {
  ActivityEntityType,
  Project,
  ProjectActivity,
  ProjectRole,
} from '../types/assurance';

interface ProjectTimelineDrawerProps {
  open: boolean;
  project: Project | undefined;
  activities: ProjectActivity[];
  userRole: ProjectRole | null;
  onClose: () => void;
  onRevertActivity: (activity: ProjectActivity) => Promise<void>;
}

const ENTITY_LABELS: Record<ActivityEntityType, string> = {
  project: 'Project Settings',
  agent_version: 'Agent Version',
  trace: 'Trace',
  test_case: 'Test Case',
  eval_run: 'Evaluation Run',
  report: 'Assurance Report',
  member: 'Team Access',
};

function getInitials(name: string): string {
  const parts = (name || 'TM').trim().split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return (name || 'TM').slice(0, 2).toUpperCase();
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function formatExactTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return '';
  return new Date(ts).toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ProjectTimelineDrawer: React.FC<ProjectTimelineDrawerProps> = ({
  open,
  project,
  activities,
  userRole,
  onClose,
  onRevertActivity,
}) => {
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [revertingId, setRevertingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  if (!open || !project) return null;

  const canRevert = userRole === 'owner' || userRole === 'editor';
  const activeRevertibles = activities.filter((a) => a.revertible && !a.reverted);

  const handleConfirmRevert = async (activity: ProjectActivity) => {
    setErrorMessage(null);
    setRevertingId(activity.id);
    try {
      await onRevertActivity(activity);
      setConfirmingId(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to revert this change right now.'
      );
    } finally {
      setRevertingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/65 backdrop-blur-xs"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Activity timeline for ${project.name}`}
        className="relative z-10 w-full sm:w-[460px] h-full bg-[#111317] border-l border-white/[0.09] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.07] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-white shrink-0" />
              <h2 className="text-[15.5px] font-semibold text-white truncate">
                Project Activity Timeline
              </h2>
            </div>
            <p className="text-[12px] text-[#8E96A5] truncate mt-0.5">{project.name}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close activity timeline"
            className="p-2 rounded-lg text-[#8B93A3] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Rolling 3-Change Policy Notice */}
        <div className="px-5 py-3 bg-[#0D0F13] border-b border-white/[0.06] flex items-start justify-between gap-3">
          <div className="text-[12px] text-[#9BA3B2] leading-relaxed">
            <span className="text-white font-medium">Rolling {MAX_REVERTIBLE_CHANGES}-change recovery</span>{' '}
            — only the latest {MAX_REVERTIBLE_CHANGES} reversible edits can be undone by the Owner or Editors. Older changes lock as permanent.
          </div>
          <span className="font-mono tabular-nums text-[11.5px] text-emerald-400 shrink-0 pt-0.5">
            {activeRevertibles.length}/{MAX_REVERTIBLE_CHANGES} saved
          </span>
        </div>

        {errorMessage && (
          <div className="mx-5 mt-3 rounded-lg bg-red-500/[0.09] border border-red-500/25 px-3.5 py-2.5 text-[12px] text-red-200">
            {errorMessage}
          </div>
        )}

        {/* Chronological Timeline List */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {activities.length === 0 ? (
            <div className="py-16 text-center space-y-2.5">
              <div className="w-10 h-10 rounded-xl bg-white/[0.05] border border-white/[0.08] flex items-center justify-center mx-auto">
                <Clock className="w-4 h-4 text-[#9BA3B2]" />
              </div>
              <div className="text-[14px] font-medium text-white">No project activity yet</div>
              <p className="text-[12.5px] text-[#8E96A5] max-w-xs mx-auto">
                Every edit to project details, agent versions, traces, test cases, evaluations, reports, and team access appears here in real time.
              </p>
            </div>
          ) : (
            <ol className="relative border-l border-white/[0.08] ml-3.5 space-y-4">
              {activities.map((item) => {
                const isConfirming = confirmingId === item.id;
                const isReverting = revertingId === item.id;
                const isRevertibleNow = item.revertible && !item.reverted;
                const isAuditOnly =
                  item.actionType === 'revert' ||
                  item.actionType === 'access' ||
                  (item.entityType === 'project' && item.actionType === 'create');
                const isPermanentLocked = !isRevertibleNow && !item.reverted && !isAuditOnly;

                return (
                  <li key={item.id} className="pl-5 relative">
                    {/* Timeline Node Dot */}
                    <span
                      aria-hidden="true"
                      className={`w-2.5 h-2.5 rounded-full absolute -left-[5.5px] top-1.5 border ${
                        isRevertibleNow
                          ? 'bg-emerald-400 border-emerald-300/60'
                          : item.reverted
                            ? 'bg-amber-400/70 border-amber-300/40'
                            : 'bg-[#2A2F3A] border-white/20'
                      }`}
                    />

                    <div
                      className={`rounded-xl border p-3.5 transition-colors ${
                        isRevertibleNow
                          ? 'bg-[#15181E] border-emerald-500/25'
                          : 'bg-[#121419] border-white/[0.06]'
                      }`}
                    >
                      {/* Actor & Timestamp Row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-white/[0.10] text-[10px] font-semibold text-white flex items-center justify-center shrink-0">
                            {getInitials(item.actorName)}
                          </span>
                          <span className="text-[12.5px] font-semibold text-white truncate">
                            {item.actorName}
                          </span>
                          <span className="text-[11px] text-[#7E8696] capitalize shrink-0">
                            · {item.actorRole}
                          </span>
                        </div>
                        <span
                          className="text-[11px] font-mono tabular-nums text-[#7E8696] shrink-0"
                          title={new Date(item.createdAt).toLocaleString()}
                        >
                          {formatRelativeTime(item.createdAt)} · {formatExactTime(item.createdAt)}
                        </span>
                      </div>

                      {/* Change Summary */}
                      <p
                        className={`text-[13px] mt-2 leading-snug ${
                          item.reverted ? 'text-[#8E96A5] line-through' : 'text-[#E5E8EE]'
                        }`}
                      >
                        {item.summary}
                      </p>

                      {/* Metadata & Action Row */}
                      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/[0.05]">
                        <div className="text-[11.5px] text-[#7E8696] flex items-center gap-1.5">
                          <span>{ENTITY_LABELS[item.entityType] ?? item.entityType}</span>
                          {item.reverted && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-300/90">
                                Reverted by {item.revertedByName || 'teammate'}
                              </span>
                            </>
                          )}
                          {isPermanentLocked && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#7E8696]">
                                <Lock className="w-3 h-3" />
                                Permanent
                              </span>
                            </>
                          )}
                          {item.actionType === 'access' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1 text-[#9BA3B2]">
                                <ShieldCheck className="w-3 h-3" />
                                Audit Log
                              </span>
                            </>
                          )}
                        </div>

                        {isRevertibleNow && (
                          <div className="flex items-center gap-1.5">
                            {canRevert ? (
                              isConfirming ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={isReverting}
                                    onClick={() => setConfirmingId(null)}
                                    className="px-2 py-1 rounded-md text-[11.5px] text-[#9BA3B2] hover:text-white cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isReverting}
                                    onClick={() => handleConfirmRevert(item)}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[11.5px] font-semibold disabled:opacity-50 cursor-pointer"
                                  >
                                    {isReverting ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <RotateCcw className="w-3 h-3" />
                                    )}
                                    <span>Confirm Revert</span>
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  disabled={revertingId !== null}
                                  onClick={() => setConfirmingId(item.id)}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-500/[0.12] hover:bg-emerald-500/[0.20] border border-emerald-500/35 text-[11.5px] font-semibold text-emerald-300 transition-colors cursor-pointer"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Revert</span>
                                </button>
                              )
                            ) : (
                              <span className="text-[11px] font-medium text-emerald-400/80">
                                Revertible (Editors+)
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
};
