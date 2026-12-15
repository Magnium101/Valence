import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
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
import brandLogoImg from '../assets/images/valence_brand_logo_1797230829682.jpg';

interface SidebarProps {
  activeSection: NavSection;
  onSelectSection: (section: NavSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const PRIMARY_NAV: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hoverMotion: string;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home, hoverMotion: 'group-hover:-translate-y-[1.5px] group-hover:scale-[1.06]' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, hoverMotion: 'group-hover:scale-[1.08] group-hover:translate-x-[1px]' },
  { id: 'traces', label: 'Trace Explorer', icon: SearchCode, hoverMotion: 'group-hover:scale-[1.08] group-hover:-rotate-6' },
  { id: 'test_cases', label: 'Test Cases', icon: CheckSquare, hoverMotion: 'group-hover:scale-[1.08]' },
  { id: 'runner', label: 'Run Evaluations', icon: PlayCircle, hoverMotion: 'group-hover:translate-x-[2px] group-hover:scale-[1.07]' },
  { id: 'results', label: 'Results', icon: Activity, hoverMotion: 'group-hover:scale-[1.1]' },
  { id: 'comparisons', label: 'Comparisons', icon: GitCompareArrows, hoverMotion: 'group-hover:scale-[1.08] group-hover:translate-x-[1.5px]' },
  { id: 'reports', label: 'Reports', icon: FileText, hoverMotion: 'group-hover:-translate-y-[1.5px] group-hover:scale-[1.06]' },
];

const SECONDARY_NAV: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  hoverMotion: string;
}[] = [
  { id: 'settings', label: 'Settings', icon: Settings, hoverMotion: 'group-hover:rotate-45 group-hover:scale-[1.06]' },
  { id: 'docs', label: 'Help & Docs', icon: HelpCircle, hoverMotion: 'group-hover:scale-[1.08]' },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activeSection,
  onSelectSection,
  mobileOpen,
  onCloseMobile,
}) => {
  const prefersReducedMotion = useReducedMotion();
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
          className="flex items-center gap-3 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/30 rounded-lg cursor-pointer"
        >
          <div className="w-8 h-8 rounded-lg overflow-hidden border border-white/10 bg-[#15181C] flex items-center justify-center shrink-0 transition-transform duration-300 ease-out group-hover:scale-[1.04]">
            {!logoError ? (
              <img
                src={brandLogoImg}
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
          className="lg:hidden p-1.5 rounded-md text-[#8C95A6] hover:text-white hover:bg-white/[0.06] cursor-pointer"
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
              className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-[13.5px] font-medium transition-all duration-200 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white/[0.085] text-white border border-white/[0.09] shadow-sm'
                  : 'text-[#9BA3B2] hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={prefersReducedMotion ? undefined : 'sidebar-active-rail'}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  aria-hidden="true"
                  className="absolute left-0 top-2 bottom-2 w-[2px] rounded-full bg-white/90"
                />
              )}
              <motion.span
                animate={
                  active && !prefersReducedMotion
                    ? { scale: [1, 1.12, 1], opacity: 1 }
                    : { scale: 1 }
                }
                transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
                className={`inline-flex items-center justify-center shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  prefersReducedMotion ? '' : item.hoverMotion
                }`}
              >
                <Icon
                  className={`w-4 h-4 transition-colors duration-200 ${
                    active ? 'text-white' : 'text-[#737C8C] group-hover:text-[#DCE1EA]'
                  }`}
                />
              </motion.span>
              <span className="transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
                {item.label}
              </span>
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
              className={`group relative w-full flex items-center gap-3 px-3 py-2 rounded-lg text-[13px] font-medium transition-all duration-200 whitespace-nowrap cursor-pointer ${
                active
                  ? 'bg-white/[0.085] text-white border border-white/[0.09]'
                  : 'text-[#8B93A3] hover:text-white hover:bg-white/[0.04] border border-transparent'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={prefersReducedMotion ? undefined : 'sidebar-active-rail'}
                  transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                  aria-hidden="true"
                  className="absolute left-0 top-1.5 bottom-1.5 w-[2px] rounded-full bg-white/90"
                />
              )}
              <span
                className={`inline-flex items-center justify-center shrink-0 transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
                  prefersReducedMotion ? '' : item.hoverMotion
                }`}
              >
                <Icon
                  className={`w-4 h-4 transition-colors duration-200 ${
                    active ? 'text-white' : 'text-[#6A7280] group-hover:text-[#DCE1EA]'
                  }`}
                />
              </span>
              <span className="transition-transform duration-200 ease-out group-hover:translate-x-[1px]">
                {item.label}
              </span>
            </button>
          );
        })}

        <div className="mt-4 pt-2">
          <div className="rounded-xl bg-gradient-to-b from-white/[0.04] to-white/[0.015] border border-white/[0.06] px-4 py-3.5">
            <div className="text-[11px] text-[#7E8696]">Built with ❤️ for</div>
            <div className="text-[12.5px] font-semibold text-white mt-0.5 tracking-tight">
              Rishabh iTech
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
