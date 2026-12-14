import React, { useState } from 'react';
import {
  Activity,
  CheckSquare,
  FileText,
  FolderKanban,
  GitCompareArrows,
  HelpCircle,
  Home,
  PlayCircle,
  SearchCode,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { NavSection } from '../types/assurance';

const LOGO_SRC = '/src/assets/images/valence_brand_logo_1797230829682.jpg';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PRIMARY_NAV: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'traces', label: 'Trace Explorer', icon: SearchCode },
  { id: 'test_cases', label: 'Test Cases', icon: CheckSquare },
  { id: 'runner', label: 'Run Evaluations', icon: PlayCircle },
  { id: 'results', label: 'Results', icon: Activity },
  { id: 'comparisons', label: 'Comparisons', icon: GitCompareArrows },
  { id: 'reports', label: 'Reports', icon: FileText },
];

const SECONDARY_NAV: { id: NavSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'docs', label: 'Help & Docs', icon: HelpCircle },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
}) => {
  const [logoError, setLogoError] = useState(false);

  const handleNav = (id: NavSection) => {
    onSelectSection(id);
    onCloseMobile();
  };

  const navContent = (
    <div className="flex flex-col h-full bg-[#101215] border-r border-white/[0.06] w-[248px] select-none">
      {/* Brand Header */}
      <div className="flex items-center justify-between px-5 h-16 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-3 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-lg"
        >
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/10 bg-[#15181C] flex items-center justify-center shrink-0">
            {!logoError ? (
              <img
                src={LOGO_SRC}
                alt="Valence Logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <ShieldCheck className="w-4 h-4 text-white" />
            )}
          </div>
          <div className="leading-tight">
            <div className="text-[15px] font-semibold tracking-tight text-white font-[var(--font-display)]">
              Valence
            </div>
            <div className="text-[11px] text-[#7E8696] font-medium">Agent Assurance</div>
          </div>
        </button>

        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-md text-[#8C95A6] hover:text-white hover:bg-white/[0.06]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Nav */}
      <nav className="flex-1 px-3 py-3 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const tourTargetMap: Partial<Record<NavSection, string>> = {
            projects: 'tour-nav-projects',
            traces: 'tour-nav-traces',
            test_cases: 'tour-nav-test-cases',
            runner: 'tour-nav-runner',
            comparisons: 'tour-nav-comparisons',
          };
          return (
            <button
              key={item.id}
              type="button"
              data-tour-target={tourTargetMap[item.id]}
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-colors whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white/[0.085] text-white border border-white/[0.08] shadow-sm'
                  : 'text-[#9BA3B2] hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#737C8C]'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Utility Links + Signature Card */}
      <div className="px-3 pb-4 pt-3 border-t border-white/[0.05] space-y-1">
        {SECONDARY_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-white/[0.085] text-white border border-white/[0.08]'
                  : 'text-[#8B93A3] hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-white' : 'text-[#6A7280]'}`} />
              <span>{item.label}</span>
            </button>
          );
        })}

        <div className="mt-4 pt-2">
          <div className="rounded-xl bg-gradient-to-b from-white/[0.04] to-white/[0.015] border border-white/[0.06] px-4 py-3.5">
            <div className="text-[11px] text-[#7E8696]">Built for</div>
            <div className="text-[12.5px] font-semibold text-white mt-0.5">
              Reliable AI Agents
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">{navContent}</aside>

      {/* Mobile slide-over sidebar */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
};
