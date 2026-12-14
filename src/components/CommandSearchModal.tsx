import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckSquare,
  FolderKanban,
  Search,
  SearchCode,
  X,
} from 'lucide-react';
import type {
  EvalRun,
  NavSection,
  Project,
  TestCase,
  Trace,
} from '../types/assurance';

interface CommandSearchModalProps {
  open: boolean;
  onClose: () => void;
  projects: Project[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  onJumpToSection: (section: NavSection) => void;
  onJumpToProject: (projectId: string) => void;
  onJumpToRun: (runId: string, projectId: string) => void;
}

export const CommandSearchModal: React.FC<CommandSearchModalProps> = ({
  open,
  onClose,
  projects,
  traces,
  testCases,
  evalRuns,
  onJumpToSection,
  onJumpToProject,
  onJumpToRun,
}) => {
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const matches = useMemo(() => {
    if (!open) return [];
    const q = query.trim().toLowerCase();
    const projectNameMap = new Map(projects.map((p) => [p.id, p.name]));
    const list: {
      id: string;
      group: string;
      title: string;
      subtitle: string;
      icon: 'project' | 'trace' | 'test' | 'run';
      action: () => void;
    }[] = [];

    for (const p of projects) {
      if (!q || p.name.toLowerCase().includes(q) || p.description.toLowerCase().includes(q)) {
        list.push({
          id: `p_${p.id}`,
          group: 'Projects',
          title: p.name,
          subtitle: p.description,
          icon: 'project',
          action: () => {
            onJumpToProject(p.id);
            onJumpToSection('projects');
            onClose();
          },
        });
      }
    }

    for (const r of evalRuns) {
      const pName = projectNameMap.get(r.projectId) ?? 'Project';
      if (
        !q ||
        r.runLabel.toLowerCase().includes(q) ||
        r.agentVersionTag.toLowerCase().includes(q) ||
        pName.toLowerCase().includes(q)
      ) {
        list.push({
          id: `r_${r.id}`,
          group: `${pName} · Run`,
          title: `${r.agentVersionTag} — ${r.runLabel}`,
          subtitle: `Score ${r.overallScore.toFixed(1)}% · ${r.passedCount} passed / ${r.failedCount} failed`,
          icon: 'run',
          action: () => {
            onJumpToRun(r.id, r.projectId);
            onClose();
          },
        });
      }
    }

    for (const tc of testCases.slice(0, 24)) {
      const pName = projectNameMap.get(tc.projectId) ?? 'Project';
      if (
        !q ||
        tc.name.toLowerCase().includes(q) ||
        tc.inputPrompt.toLowerCase().includes(q) ||
        pName.toLowerCase().includes(q)
      ) {
        list.push({
          id: `tc_${tc.id}`,
          group: `${pName} · Test`,
          title: tc.name,
          subtitle: tc.inputPrompt,
          icon: 'test',
          action: () => {
            onJumpToProject(tc.projectId);
            onJumpToSection('test_cases');
            onClose();
          },
        });
      }
    }

    for (const tr of traces.slice(0, 18)) {
      const pName = projectNameMap.get(tr.projectId) ?? 'Project';
      if (!q || tr.title.toLowerCase().includes(q) || pName.toLowerCase().includes(q)) {
        list.push({
          id: `tr_${tr.id}`,
          group: `${pName} · Trace`,
          title: tr.title,
          subtitle: tr.messages[0]?.content ?? '',
          icon: 'trace',
          action: () => {
            onJumpToProject(tr.projectId);
            onJumpToSection('traces');
            onClose();
          },
        });
      }
    }

    return list.slice(0, 12);
  }, [query, projects, evalRuns, testCases, traces, onJumpToProject, onJumpToRun, onJumpToSection, onClose]);

  if (!open) return null;

  const renderIcon = (kind: 'project' | 'trace' | 'test' | 'run') => {
    if (kind === 'project') return <FolderKanban className="w-4 h-4 text-[#9BA3B2]" />;
    if (kind === 'run') return <Activity className="w-4 h-4 text-[#9BA3B2]" />;
    if (kind === 'test') return <CheckSquare className="w-4 h-4 text-[#9BA3B2]" />;
    return <SearchCode className="w-4 h-4 text-[#9BA3B2]" />;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20 px-4">
      <div className="fixed inset-0 bg-black/70 backdrop-blur-xs" onClick={onClose} />
      <div className="relative z-10 w-full max-w-xl surface-glass rounded-2xl overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-white/[0.08]">
          <Search className="w-4 h-4 text-[#8E96A5] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search projects, test cases, traces, or evaluation runs..."
            className="flex-1 bg-transparent text-[14px] text-white placeholder-[#6E7685] focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="p-1 rounded-md text-[#8E96A5] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-[380px] overflow-y-auto divide-y divide-white/[0.05]">
          {matches.length === 0 ? (
            <div className="py-10 text-center text-[13px] text-[#8E96A5]">
              No matching records found.
            </div>
          ) : (
            matches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={m.action}
                className="w-full text-left px-4 py-3 hover:bg-white/[0.06] flex items-start gap-3 transition-colors cursor-pointer"
              >
                <div className="pt-0.5 shrink-0">{renderIcon(m.icon)}</div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13.5px] font-medium text-white truncate">{m.title}</span>
                    <span className="text-[11px] text-[#7E8696] shrink-0">{m.group}</span>
                  </div>
                  <p className="text-[12px] text-[#8B93A3] truncate mt-0.5">{m.subtitle}</p>
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
