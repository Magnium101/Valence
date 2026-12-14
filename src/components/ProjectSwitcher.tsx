import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  FolderKanban,
  FolderPlus,
  Layers,
  Lock,
  Search,
} from 'lucide-react';
import {
  DOMAIN_LABELS,
  getUserProjectRole,
  type AgentVersion,
  type EvalRun,
  type Project,
} from '../types/assurance';

interface ProjectSwitcherProps {
  projects: Project[];
  agentVersions: AgentVersion[];
  evalRuns: EvalRun[];
  activeProjectId: string;
  dashboardScope: 'all' | string;
  isOnDashboard: boolean;
  currentUserId: string;
  userEmail: string;
  disabled?: boolean;
  onSelectProject: (projectId: string) => void;
  onSelectAllProjects: () => void;
  onCreateNewProject: () => void;
}

export const ProjectSwitcher: React.FC<ProjectSwitcherProps> = ({
  projects,
  agentVersions,
  evalRuns,
  activeProjectId,
  dashboardScope,
  isOnDashboard,
  currentUserId,
  userEmail,
  disabled = false,
  onSelectProject,
  onSelectAllProjects,
  onCreateNewProject,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const showingAll = isOnDashboard && dashboardScope === 'all';
  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? projects[0] ?? null,
    [projects, activeProjectId]
  );

  // Close on outside click or Escape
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

  // Focus inline search when dropdown opens with many projects
  useEffect(() => {
    if (open) {
      setQuery('');
      if (projects.length >= 6) {
        window.setTimeout(() => searchInputRef.current?.focus(), 30);
      }
    }
  }, [open, projects.length]);

  const filteredProjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        DOMAIN_LABELS[p.domain].toLowerCase().includes(q)
    );
  }, [projects, query]);

  const { versionCounts, runCounts } = useMemo(() => {
    const vMap = new Map<string, number>();
    const rMap = new Map<string, number>();
    for (const v of agentVersions) vMap.set(v.projectId, (vMap.get(v.projectId) ?? 0) + 1);
    for (const r of evalRuns) rMap.set(r.projectId, (rMap.get(r.projectId) ?? 0) + 1);
    return { versionCounts: vMap, runCounts: rMap };
  }, [agentVersions, evalRuns]);

  if (projects.length === 0) {
    return (
      <button
        type="button"
        onClick={onCreateNewProject}
        className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#14171B] hover:bg-[#191D23] border border-white/[0.08] text-[13px] font-medium text-[#D1D5DB] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <FolderPlus className="w-3.5 h-3.5 text-[#9BA3B2]" />
        <span>Create Project</span>
      </button>
    );
  }

  const triggerLabel = showingAll
    ? 'All Projects'
    : activeProject?.name ?? 'Select Project';

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={
          disabled
            ? 'Project switching is paused while an evaluation is running'
            : showingAll
              ? 'Viewing live stats across all projects'
              : `Active project: ${activeProject?.name ?? ''}`
        }
        onClick={() => {
          if (!disabled) setOpen((prev) => !prev);
        }}
        className={`inline-flex items-center gap-2 sm:gap-2.5 h-9 px-2.5 sm:px-3 rounded-xl border text-[13px] transition-colors whitespace-nowrap shrink-0 ${
          disabled
            ? 'bg-[#14171B]/60 border-white/[0.06] text-[#7E8696] cursor-not-allowed'
            : 'bg-[#14171B] hover:bg-[#191D23] border-white/[0.08] text-white cursor-pointer'
        }`}
      >
        {disabled ? (
          <Lock className="w-3.5 h-3.5 text-[#7E8696] shrink-0" />
        ) : showingAll ? (
          <Layers className="w-3.5 h-3.5 text-[#C8CFD9] shrink-0" />
        ) : (
          <FolderKanban className="w-3.5 h-3.5 text-[#C8CFD9] shrink-0" />
        )}

        <span className="max-w-[120px] sm:max-w-[200px] truncate font-medium">
          {triggerLabel}
        </span>

        {showingAll && (
          <span className="hidden md:inline font-mono tabular-nums text-[11px] text-[#7E8696]">
            {projects.length}
          </span>
        )}

        <ChevronDown
          className={`w-3.5 h-3.5 text-[#7E8696] shrink-0 transition-transform duration-150 ${
            open ? 'rotate-180 text-white' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label="Switch active project"
          className="absolute left-0 mt-2 w-[min(310px,calc(100vw-2rem))] rounded-xl bg-[#13161B] border border-white/[0.11] shadow-[0_20px_50px_-12px_rgba(0,0,0,0.85)] z-50 overflow-hidden"
        >
          {projects.length >= 6 && (
            <div className="p-2 border-b border-white/[0.06]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#737C8C] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter projects..."
                  className="w-full rounded-lg bg-[#0B0C0E] border border-white/[0.08] pl-8 pr-2.5 py-1.5 text-[12.5px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/25"
                />
              </div>
            </div>
          )}

          {/* All Projects Portfolio Option */}
          <div className="p-1.5 border-b border-white/[0.06]">
            <button
              type="button"
              role="option"
              aria-selected={showingAll}
              onClick={() => {
                onSelectAllProjects();
                setOpen(false);
              }}
              className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                showingAll
                  ? 'bg-white/[0.09] text-white'
                  : 'text-[#C8CFD9] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Layers className="w-4 h-4 text-[#9BA3B2] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[13px] font-medium truncate">All Projects</div>
                  <div className="text-[11px] text-[#7E8696] font-mono tabular-nums truncate">
                    {projects.length} projects · {evalRuns.length} runs
                    {!isOnDashboard ? ' · Dashboard' : ''}
                  </div>
                </div>
              </div>
              {showingAll && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
            </button>
          </div>

          {/* Individual Projects List */}
          <div className="p-1.5 max-h-[264px] overflow-y-auto space-y-0.5">
            {filteredProjects.length === 0 ? (
              <div className="px-3 py-4 text-center text-[12px] text-[#7E8696]">
                No matching projects.
              </div>
            ) : (
              filteredProjects.map((proj) => {
                const isSelected = !showingAll && proj.id === activeProject?.id;
                const isLastActive = showingAll && proj.id === activeProject?.id;
                const role = getUserProjectRole(proj, currentUserId, userEmail);
                const vCount = versionCounts.get(proj.id) ?? 0;
                const rCount = runCounts.get(proj.id) ?? 0;

                return (
                  <button
                    key={proj.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onClick={() => {
                      onSelectProject(proj.id);
                      setOpen(false);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-white/[0.09] text-white'
                        : 'text-[#D1D5DB] hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium truncate flex items-center gap-2">
                        <span className="truncate">{proj.name}</span>
                        {isLastActive && (
                          <span className="text-[10.5px] font-normal text-[#7E8696] shrink-0">
                            last active
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#7E8696] truncate mt-0.5">
                        <span>{DOMAIN_LABELS[proj.domain]}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">{vCount}v</span>
                        <span aria-hidden="true"> · </span>
                        <span className="font-mono tabular-nums">
                          {rCount} {rCount === 1 ? 'run' : 'runs'}
                        </span>
                        {role && role !== 'owner' && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="capitalize text-[#9BA3B2]">Shared ({role})</span>
                          </>
                        )}
                      </div>
                    </div>
                    {isSelected && <Check className="w-3.5 h-3.5 text-white shrink-0" />}
                  </button>
                );
              })
            )}
          </div>

          {/* Footer Action: Create Project */}
          <div className="p-1.5 border-t border-white/[0.06]">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onCreateNewProject();
              }}
              className="w-full text-left px-3 py-2 rounded-lg flex items-center gap-2 text-[12.5px] font-medium text-[#C8CFD9] hover:text-white hover:bg-white/[0.05] transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-[#9BA3B2]" />
              <span>New Project</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
