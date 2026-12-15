import React, {
  Suspense,
  forwardRef,
  lazy,
  useCallback,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Activity,
  CheckSquare,
  ChevronDown,
  Cloud,
  FileText,
  FolderKanban,
  GitCompareArrows,
  HelpCircle,
  Home,
  PlayCircle,
  Search,
  SearchCode,
  Settings,
} from 'lucide-react';
import brandLogoImg from '../assets/images/valence_brand_logo_1797230829682.jpg';
import {
  SHOWCASE_ACTIVITIES,
  SHOWCASE_COMPARISON,
  SHOWCASE_OWNER_EMAIL,
  SHOWCASE_OWNER_UID,
  SHOWCASE_PRECOMPUTED_REPORT,
  SHOWCASE_PROJECTS,
  SHOWCASE_PROJECT_ID,
  SHOWCASE_RESULTS,
  SHOWCASE_RUNS,
  SHOWCASE_SAVED_REPORTS,
  SHOWCASE_TEST_CASES,
  SHOWCASE_TRACES,
  SHOWCASE_USER,
  SHOWCASE_VERSIONS,
  getShowcasePresence,
} from '../data/filmShowcaseData';
import {
  CLOSING_VEIL_START_SEC,
  FILM_STORYBOARD,
  LANDING_AUTO_EXIT_SEC,
  WALKTHROUGH_TOTAL_SEC,
  type FilmChapter,
  type RectBox,
} from '../data/filmStoryboard';
import type { NavSection } from '../types/assurance';
import type { FilmPlaybackClock } from '../lib/walkthroughAudioEngine';
import { LivePresenceBar } from './LivePresenceBar';

// Dynamic imports match App.tsx so Vite cleanly code-splits every workspace view out of the landing bundle
const loadDashboardView = () => import('./DashboardView');
const loadProjectsView = () => import('./ProjectsView');
const loadTraceExplorerView = () => import('./TraceExplorerView');
const loadTestCasesView = () => import('./TestCasesView');
const loadScenarioRunnerView = () => import('./ScenarioRunnerView');
const loadResultsView = () => import('./ResultsView');
const loadComparisonsView = () => import('./ComparisonsView');
const loadReportsView = () => import('./ReportsView');
const loadProjectTimelineDrawer = () => import('./ProjectTimelineDrawer');
const loadResultForensicsDrawer = () => import('./ResultForensicsDrawer');

const DashboardView = lazy(() =>
  loadDashboardView().then((m) => ({ default: m.DashboardView }))
);
const ProjectsView = lazy(() =>
  loadProjectsView().then((m) => ({ default: m.ProjectsView }))
);
const TraceExplorerView = lazy(() =>
  loadTraceExplorerView().then((m) => ({ default: m.TraceExplorerView }))
);
const TestCasesView = lazy(() =>
  loadTestCasesView().then((m) => ({ default: m.TestCasesView }))
);
const ScenarioRunnerView = lazy(() =>
  loadScenarioRunnerView().then((m) => ({ default: m.ScenarioRunnerView }))
);
const ResultsView = lazy(() =>
  loadResultsView().then((m) => ({ default: m.ResultsView }))
);
const ComparisonsView = lazy(() =>
  loadComparisonsView().then((m) => ({ default: m.ComparisonsView }))
);
const ReportsView = lazy(() =>
  loadReportsView().then((m) => ({ default: m.ReportsView }))
);
const ProjectTimelineDrawer = lazy(() =>
  loadProjectTimelineDrawer().then((m) => ({ default: m.ProjectTimelineDrawer }))
);
const ResultForensicsDrawer = lazy(() =>
  loadResultForensicsDrawer().then((m) => ({ default: m.ResultForensicsDrawer }))
);

let chunksPrefetched = false;
export function prefetchWalkthroughTabChunks(): void {
  if (chunksPrefetched) return;
  chunksPrefetched = true;
  void Promise.allSettled([
    loadDashboardView(),
    loadProjectsView(),
    loadTraceExplorerView(),
    loadTestCasesView(),
    loadScenarioRunnerView(),
    loadResultsView(),
    loadComparisonsView(),
    loadReportsView(),
    loadProjectTimelineDrawer(),
    loadResultForensicsDrawer(),
  ]);
}

const STAGE_W = 1440;
const STAGE_H = 900;
const RIPPLE_SLOTS = 2;

const SIDEBAR_ITEMS: {
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'traces', label: 'Trace Explorer', icon: SearchCode },
  { id: 'test_cases', label: 'Test Cases', icon: CheckSquare },
  { id: 'runner', label: 'Run Evaluations', icon: PlayCircle },
  { id: 'results', label: 'Results', icon: Activity },
  { id: 'comparisons', label: 'Comparisons', icon: GitCompareArrows },
  { id: 'reports', label: 'Reports', icon: FileText },
];

const noop = () => {};
const noopAsync = async () => {};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function easeOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return 1 - Math.pow(1 - x, 3);
}

interface ClickRipple {
  x: number;
  y: number;
  elapsed: number;
}

interface ChoreographyFrame {
  chapter: FilmChapter;
  chapterIndex: number;
  chapterProgress: number;
  activeTab: NavSection;
  timelineOpen: boolean;
  forensicsResultId: string | null;
  openingVeilOpacity: number;
  closingVeilOpacity: number;
  isInClosingPitch: boolean;
  spotlightOpacity: number;
  spotlightRect: RectBox | null;
  screenSpotlightRect: RectBox | null;
  calloutOpacity: number;
  cameraScale: number;
  cameraTx: number;
  cameraTy: number;
  cursorVisible: boolean;
  cursorX: number;
  cursorY: number;
  cursorPress: number;
  ripples: ClickRipple[];
}

function getFocusClickPoint(chapter: FilmChapter): { x: number; y: number } {
  if (!chapter.spotlightRect) return { x: 720, y: 450 };
  const r = chapter.spotlightRect;
  return {
    x: Math.round(r.x + r.w * 0.52),
    y: Math.round(r.y + Math.min(r.h * 0.34, 120)),
  };
}

function computeFrame(tSec: number, reserveLeftRail: boolean): ChoreographyFrame {
  const t = clamp(tSec, 0, WALKTHROUGH_TOTAL_SEC);

  let chapterIndex = 0;
  for (let i = 0; i < FILM_STORYBOARD.length; i++) {
    if (t >= FILM_STORYBOARD[i].startSec) {
      chapterIndex = i;
    }
  }
  const chapter = FILM_STORYBOARD[chapterIndex];
  const prevChapter = chapterIndex > 0 ? FILM_STORYBOARD[chapterIndex - 1] : null;
  const chapterSpan = Math.max(0.1, chapter.endSec - chapter.startSec);
  const chapterProgress = clamp((t - chapter.startSec) / chapterSpan, 0, 1);

  const activeTab: NavSection =
    chapter.clickTabSec !== null && t < chapter.clickTabSec && prevChapter
      ? prevChapter.tab
      : chapter.tab;

  const timelineOpen = Boolean(
    chapter.openTimelineDrawer &&
      chapter.clickTabSec !== null &&
      t >= chapter.clickTabSec &&
      (chapter.zoomOutSec === null || t < chapter.zoomOutSec + 0.65)
  );
  const forensicsResultId =
    chapter.openForensicsResultId &&
    chapter.clickFocusSec !== null &&
    t >= chapter.clickFocusSec &&
    (chapter.zoomOutSec === null || t < chapter.zoomOutSec + 0.65)
      ? chapter.openForensicsResultId
      : null;

  let openingVeilOpacity = 0;
  if (t < 2.5) {
    openingVeilOpacity = 1;
  } else if (t < 4.2) {
    openingVeilOpacity = 1 - easeInOutCubic((t - 2.5) / 1.7);
  }

  let closingVeilOpacity = 0;
  if (t > CLOSING_VEIL_START_SEC) {
    closingVeilOpacity = easeInOutCubic((t - CLOSING_VEIL_START_SEC) / 1.5);
  }
  const isInClosingPitch = t >= CLOSING_VEIL_START_SEC;

  let zoomMix = 0;
  let spotlightOpacity = 0;
  let calloutOpacity = 0;

  if (chapter.zoomInSec !== null && chapter.zoomOutSec !== null && chapter.spotlightRect) {
    const zoomInDur = 0.85;
    const zoomOutDur = 0.85;

    if (t >= chapter.zoomInSec && t < chapter.zoomOutSec) {
      zoomMix = easeInOutCubic((t - chapter.zoomInSec) / zoomInDur);
    } else if (t >= chapter.zoomOutSec && t < chapter.zoomOutSec + zoomOutDur) {
      zoomMix = 1 - easeInOutCubic((t - chapter.zoomOutSec) / zoomOutDur);
    }

    spotlightOpacity = zoomMix;
    if (t >= chapter.zoomInSec + 0.25 && t < chapter.zoomOutSec - 0.15) {
      calloutOpacity = easeInOutCubic((t - (chapter.zoomInSec + 0.25)) / 0.45);
    } else if (t >= chapter.zoomOutSec - 0.15 && t < chapter.zoomOutSec + 0.3) {
      calloutOpacity = 1 - easeInOutCubic((t - (chapter.zoomOutSec - 0.15)) / 0.45);
    }
  }

  let maxSafeZoom = chapter.zoomScale;
  const padLeft = reserveLeftRail ? 184 : 36;
  const padRight = 32;
  const padTop = 44;
  const padBottom = 36;

  if (chapter.spotlightRect && maxSafeZoom > 1) {
    const r = chapter.spotlightRect;
    const fitW = (STAGE_W - 72) / Math.max(1, r.w);
    const fitH = (STAGE_H - 96) / Math.max(1, r.h);
    maxSafeZoom = clamp(Math.min(chapter.zoomScale, fitW, fitH), 1, 1.24);
  }

  const cameraScale = lerp(1, maxSafeZoom, zoomMix);
  let cameraTx = 0;
  let cameraTy = 0;
  let screenSpotlightRect: RectBox | null = chapter.spotlightRect;

  if (chapter.spotlightRect) {
    const r = chapter.spotlightRect;
    if (cameraScale > 1.001) {
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const safeCenterX = (padLeft + (STAGE_W - padRight)) / 2;
      const safeCenterY = (padTop + (STAGE_H - padBottom)) / 2;

      const desiredTx = safeCenterX - STAGE_W / 2 - (cx - STAGE_W / 2) * cameraScale;
      const desiredTy = safeCenterY - STAGE_H / 2 - (cy - STAGE_H / 2) * cameraScale;

      const maxTx = (STAGE_W * (cameraScale - 1)) / 2;
      const maxTy = (STAGE_H * (cameraScale - 1)) / 2;

      const marginX = 28;
      const marginY = 32;
      const minTxSpot = marginX - STAGE_W / 2 - (r.x - STAGE_W / 2) * cameraScale;
      const maxTxSpot = STAGE_W - marginX - STAGE_W / 2 - (r.x + r.w - STAGE_W / 2) * cameraScale;
      const minTySpot = marginY - STAGE_H / 2 - (r.y - STAGE_H / 2) * cameraScale;
      const maxTySpot = STAGE_H - marginY - STAGE_H / 2 - (r.y + r.h - STAGE_H / 2) * cameraScale;

      const loTx = Math.max(-maxTx, minTxSpot);
      const hiTx = Math.min(maxTx, maxTxSpot);
      const loTy = Math.max(-maxTy, minTySpot);
      const hiTy = Math.min(maxTy, maxTySpot);

      cameraTx = loTx <= hiTx ? clamp(desiredTx, loTx, hiTx) : clamp(desiredTx, -maxTx, maxTx);
      cameraTy = loTy <= hiTy ? clamp(desiredTy, loTy, hiTy) : clamp(desiredTy, -maxTy, maxTy);
    }

    screenSpotlightRect = {
      x: STAGE_W / 2 + cameraTx + (r.x - STAGE_W / 2) * cameraScale,
      y: STAGE_H / 2 + cameraTy + (r.y - STAGE_H / 2) * cameraScale,
      w: r.w * cameraScale,
      h: r.h * cameraScale,
    };
  }

  const cursorVisible = t >= 4.4 && t < CLOSING_VEIL_START_SEC + 0.6;
  let cursorX = 760;
  let cursorY = 470;
  let cursorPress = 0;
  const ripples: ClickRipple[] = [];

  const prevRest = prevChapter ? getFocusClickPoint(prevChapter) : { x: 760, y: 470 };
  const tabPos = chapter.tabClickPos;
  const focusPos = getFocusClickPoint(chapter);

  if (chapterIndex === 0) {
    const drift = clamp((t - 4.4) / 7.8, 0, 1);
    cursorX = lerp(820, 620, easeInOutCubic(drift));
    cursorY = lerp(520, 390, easeInOutCubic(drift));
  } else if (tabPos && chapter.clickTabSec !== null && chapter.clickFocusSec !== null) {
    if (t < chapter.clickTabSec) {
      const glideStart = chapter.startSec - 0.15;
      const p = easeInOutCubic((t - glideStart) / Math.max(0.25, chapter.clickTabSec - glideStart));
      cursorX = lerp(prevRest.x, tabPos.x, p);
      cursorY = lerp(prevRest.y, tabPos.y, p) - Math.sin(p * Math.PI) * 32;
    } else if (t < chapter.clickTabSec + 0.32) {
      cursorX = tabPos.x;
      cursorY = tabPos.y;
    } else if (t < chapter.clickFocusSec) {
      const p = easeInOutCubic(
        (t - (chapter.clickTabSec + 0.32)) /
          Math.max(0.3, chapter.clickFocusSec - (chapter.clickTabSec + 0.32))
      );
      cursorX = lerp(tabPos.x, focusPos.x, p);
      cursorY = lerp(tabPos.y, focusPos.y, p) - Math.sin(p * Math.PI) * 28;
    } else {
      const settle = easeInOutCubic((t - chapter.clickFocusSec) / 1.4);
      cursorX = lerp(focusPos.x, focusPos.x + 24, settle);
      cursorY = lerp(focusPos.y, focusPos.y + 18, settle);
    }
  } else if (chapter.clickFocusSec !== null) {
    if (t < chapter.clickFocusSec) {
      const p = easeInOutCubic(
        (t - chapter.startSec) / Math.max(0.3, chapter.clickFocusSec - chapter.startSec)
      );
      cursorX = lerp(620, focusPos.x, p);
      cursorY = lerp(390, focusPos.y, p) - Math.sin(p * Math.PI) * 24;
    } else {
      const settle = easeInOutCubic((t - chapter.clickFocusSec) / 1.4);
      cursorX = lerp(focusPos.x, focusPos.x + 28, settle);
      cursorY = lerp(focusPos.y, focusPos.y + 16, settle);
    }
  }

  const activeClicks: Array<{ time: number; pos: { x: number; y: number } }> = [];
  if (prevChapter) {
    if (prevChapter.clickTabSec !== null && prevChapter.tabClickPos) {
      activeClicks.push({ time: prevChapter.clickTabSec, pos: prevChapter.tabClickPos });
    }
    if (prevChapter.clickFocusSec !== null) {
      activeClicks.push({ time: prevChapter.clickFocusSec, pos: getFocusClickPoint(prevChapter) });
    }
  }
  if (chapter.clickTabSec !== null && tabPos) {
    activeClicks.push({ time: chapter.clickTabSec, pos: tabPos });
  }
  if (chapter.clickFocusSec !== null) {
    activeClicks.push({ time: chapter.clickFocusSec, pos: focusPos });
  }

  for (const ck of activeClicks) {
    const dt = t - ck.time;
    if (dt >= -0.06 && dt < 0.24) {
      cursorPress = Math.max(cursorPress, Math.sin(clamp((dt + 0.06) / 0.3, 0, 1) * Math.PI));
    }
    if (dt >= 0 && dt < 0.86 && ripples.length < RIPPLE_SLOTS) {
      ripples.push({ x: ck.pos.x, y: ck.pos.y, elapsed: dt });
    }
  }

  return {
    chapter,
    chapterIndex,
    chapterProgress,
    activeTab,
    timelineOpen,
    forensicsResultId,
    openingVeilOpacity,
    closingVeilOpacity,
    isInClosingPitch,
    spotlightOpacity,
    spotlightRect: chapter.spotlightRect,
    screenSpotlightRect,
    calloutOpacity,
    cameraScale,
    cameraTx,
    cameraTy,
    cursorVisible,
    cursorX,
    cursorY,
    cursorPress,
    ripples,
  };
}

function getCalloutCoords(
  screenRect: RectBox,
  placement: 'top' | 'bottom' | 'left' | 'right',
  reserveLeftRail: boolean
): { left: number; top: number; width: number } {
  const cardW = 340;
  const cardH = 126;
  const gap = 22;
  const minX = reserveLeftRail ? 236 : 32;
  const maxX = STAGE_W - cardW - 32;
  const minY = 82;
  const maxY = STAGE_H - cardH - 32;

  let left = clamp(screenRect.x + screenRect.w / 2 - cardW / 2, minX, maxX);
  let top = clamp(screenRect.y + screenRect.h + gap, minY, maxY);

  if (placement === 'right') {
    const rightSpace = STAGE_W - 32 - (screenRect.x + screenRect.w + gap);
    if (rightSpace >= cardW * 0.85) {
      left = clamp(screenRect.x + screenRect.w + gap, minX, maxX);
      top = clamp(screenRect.y + 28, minY, maxY);
    }
  } else if (placement === 'left') {
    const leftSpace = screenRect.x - gap - minX;
    if (leftSpace >= cardW * 0.85) {
      left = clamp(screenRect.x - cardW - gap, minX, maxX);
      top = clamp(screenRect.y + 40, minY, maxY);
    }
  } else if (placement === 'top') {
    const topSpace = screenRect.y - gap - minY;
    if (topSpace >= cardH * 0.85) {
      left = clamp(screenRect.x + screenRect.w / 2 - cardW / 2, minX, maxX);
      top = clamp(screenRect.y - cardH - gap, minY, maxY);
    }
  } else {
    const bottomSpace = STAGE_H - 32 - (screenRect.y + screenRect.h + gap);
    if (bottomSpace < cardH * 0.85) {
      left = clamp(screenRect.x + screenRect.w / 2 - cardW / 2, minX, maxX);
      top = clamp(screenRect.y - cardH - gap, minY, maxY);
    }
  }

  if (top < 96 && left + cardW > STAGE_W - 310) {
    left = Math.max(minX, STAGE_W - 320 - cardW);
  }

  return { left, top, width: cardW };
}

/**
 * Memoized workspace layer with keep-alive tab slots (`content-visibility: hidden` on inactive tabs).
 * Eliminates 100% of React re-renders during 60fps camera/cursor motion and makes chapter seeks <4ms.
 */
const FilmWorkspaceSurface: React.FC<{
  activeTab: NavSection;
  visitedTabs: NavSection[];
  timelineOpen: boolean;
  forensicsResultId: string | null;
}> = React.memo(({ activeTab, visitedTabs, timelineOpen, forensicsResultId }) => {
  const presenceList = useMemo(() => getShowcasePresence(), []);
  const activeProject = SHOWCASE_PROJECTS[0];

  const forensicsResult = useMemo(
    () =>
      forensicsResultId
        ? SHOWCASE_RESULTS.find((r) => r.id === forensicsResultId) ?? null
        : null,
    [forensicsResultId]
  );

  const slotStyle = (tab: NavSection): React.CSSProperties => {
    const isActive = activeTab === tab;
    return {
      visibility: isActive ? 'visible' : 'hidden',
      opacity: isActive ? 1 : 0,
      zIndex: isActive ? 2 : 0,
      contentVisibility: isActive ? 'visible' : 'hidden',
      contain: 'layout style',
    };
  };

  return (
    <>
      {/* Authentic Valence Sidebar */}
      <aside className="w-[232px] shrink-0 h-full bg-[#0B0C0F] border-r border-white/[0.06] flex flex-col">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/[0.06] shrink-0">
          <div className="w-7 h-7 rounded-lg overflow-hidden border border-white/[0.10] bg-[#14171D] shrink-0">
            <img src={brandLogoImg} alt="Valence" decoding="async" className="w-full h-full object-cover" />
          </div>
          <div className="min-w-0">
            <div className="text-[14px] font-semibold text-white leading-none tracking-[-0.01em]">
              Valence
            </div>
            <div className="text-[10.5px] text-[#7D8596] mt-0.5 truncate">Agent Assurance</div>
          </div>
        </div>

        <nav className="flex-1 px-2.5 py-3 space-y-0.5 overflow-hidden">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <div
                key={item.id}
                className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-[13px] font-medium transition-colors ${
                  isActive
                    ? 'bg-white/[0.09] text-white border border-white/[0.09]'
                    : 'text-[#8E96A5] border border-transparent'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-[#6E7685]'}`} />
                <span className="truncate">{item.label}</span>
              </div>
            );
          })}
        </nav>

        <div className="px-2.5 py-3 border-t border-white/[0.06] space-y-0.5 shrink-0">
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#8E96A5]">
            <Settings className="w-4 h-4 text-[#6E7685]" />
            <span>Settings</span>
          </div>
          <div className="flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] text-[#8E96A5]">
            <HelpCircle className="w-4 h-4 text-[#6E7685]" />
            <span>Help &amp; Docs</span>
          </div>
          <div className="mt-2 rounded-xl bg-white/[0.03] border border-white/[0.06] px-3 py-2.5">
            <div className="text-[10.5px] text-[#7D8596]">Built with ❤️ for</div>
            <div className="text-[12px] font-semibold text-white mt-0.5">Rishabh iTech</div>
          </div>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 min-w-0 h-full flex flex-col bg-[#090A0D] overflow-hidden">
        <header className="h-14 shrink-0 px-6 border-b border-white/[0.06] bg-[#0B0C0F]/95 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#14161B] border border-white/[0.08] text-[12.5px] text-white font-medium whitespace-nowrap">
              <FolderKanban className="w-3.5 h-3.5 text-[#9BA3B2]" />
              <span>{activeProject.name}</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#7D8596]" />
            </div>

            <div className="w-72 flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#111318] border border-white/[0.07] text-[12px] text-[#7A8294]">
              <span className="inline-flex items-center gap-2 truncate">
                <Search className="w-3.5 h-3.5" />
                <span>Search projects, tests, or runs...</span>
              </span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/[0.06] text-[#9BA3B2]">
                ⌘K
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <LivePresenceBar
              presenceList={presenceList}
              currentUserId={SHOWCASE_OWNER_UID}
              userRole="owner"
              projectName={activeProject.name}
              revertibleCount={3}
              onOpenTimeline={noop}
            />

            <div className="inline-flex items-center gap-2 pl-2.5 pr-1.5 py-1 rounded-full bg-[#14161B] border border-white/[0.08] text-[12px] text-[#E4E7EE]">
              <Cloud className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-medium">Elena Vance</span>
              <span className="w-6 h-6 rounded-full bg-white/[0.10] text-[10px] font-semibold text-white flex items-center justify-center">
                EV
              </span>
            </div>
          </div>
        </header>

        {/* Keep-Alive Tab Slots for Instantaneous (<4ms) Chapter Switching */}
        <main className="relative flex-1 min-h-0 overflow-hidden">
          <Suspense fallback={null}>
            {visitedTabs.includes('dashboard') && (
              <div style={slotStyle('dashboard')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <DashboardView
                  projects={SHOWCASE_PROJECTS}
                  agentVersions={SHOWCASE_VERSIONS}
                  traces={SHOWCASE_TRACES}
                  testCases={SHOWCASE_TEST_CASES}
                  evalRuns={SHOWCASE_RUNS}
                  evalResults={SHOWCASE_RESULTS}
                  dashboardScope={SHOWCASE_PROJECT_ID}
                  onChangeScope={noop}
                  onNavigate={noop}
                  onInspectRun={noop}
                  onInspectResult={noop}
                  disableAnimations
                />
              </div>
            )}

            {visitedTabs.includes('projects') && (
              <div style={slotStyle('projects')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <ProjectsView
                  projects={SHOWCASE_PROJECTS}
                  activeProjectId={SHOWCASE_PROJECT_ID}
                  currentUserId={SHOWCASE_OWNER_UID}
                  userEmail={SHOWCASE_OWNER_EMAIL}
                  agentVersions={SHOWCASE_VERSIONS}
                  traces={SHOWCASE_TRACES}
                  testCases={SHOWCASE_TEST_CASES}
                  evalRuns={SHOWCASE_RUNS}
                  evalResults={SHOWCASE_RESULTS}
                  savedReports={SHOWCASE_SAVED_REPORTS}
                  projectActivities={SHOWCASE_ACTIVITIES}
                  projectPresence={presenceList}
                  onSelectProject={noop}
                  onCreateProject={noop}
                  onUpdateProjectMetadata={noopAsync}
                  onInviteCollaborator={noopAsync}
                  onChangeCollaboratorRole={noopAsync}
                  onRemoveCollaborator={noopAsync}
                  onOpenTimeline={noop}
                  onCreateAgentVersion={noop}
                  onDeleteProjectCascade={noopAsync}
                  onRunWithVersion={noop}
                />
              </div>
            )}

            {visitedTabs.includes('traces') && (
              <div style={slotStyle('traces')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <TraceExplorerView
                  traces={SHOWCASE_TRACES}
                  activeProject={activeProject}
                  activeProjectId={SHOWCASE_PROJECT_ID}
                  ownerId={SHOWCASE_OWNER_UID}
                  canEdit={true}
                  generatingTests={false}
                  onImportTraces={noop}
                  onGenerateTests={noopAsync}
                  onGoToProjects={noop}
                />
              </div>
            )}

            {visitedTabs.includes('test_cases') && (
              <div style={slotStyle('test_cases')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <TestCasesView
                  testCases={SHOWCASE_TEST_CASES}
                  activeProject={activeProject}
                  activeProjectId={SHOWCASE_PROJECT_ID}
                  ownerId={SHOWCASE_OWNER_UID}
                  canEdit={true}
                  onSaveTestCase={noop}
                  onDeleteTestCase={noop}
                  onApproveTestCase={noop}
                />
              </div>
            )}

            {visitedTabs.includes('runner') && (
              <div style={slotStyle('runner')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <ScenarioRunnerView
                  activeProject={activeProject}
                  activeProjectId={SHOWCASE_PROJECT_ID}
                  ownerId={SHOWCASE_OWNER_UID}
                  canEdit={true}
                  agentVersions={SHOWCASE_VERSIONS}
                  testCases={SHOWCASE_TEST_CASES}
                  initialVersionId="ver_concierge_v2"
                  geminiConfigured={true}
                  defaultExecutionMode="live_gemini"
                  onRunCompleted={noop}
                  onInspectResult={noop}
                />
              </div>
            )}

            {visitedTabs.includes('results') && (
              <div style={slotStyle('results')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <ResultsView
                  activeProject={activeProject}
                  evalRuns={SHOWCASE_RUNS}
                  evalResults={SHOWCASE_RESULTS}
                  selectedRunId="run_v2_latest"
                  onSelectRunId={noop}
                  onInspectResult={noop}
                />
              </div>
            )}

            {visitedTabs.includes('comparisons') && (
              <div style={slotStyle('comparisons')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <ComparisonsView
                  activeProject={activeProject}
                  evalRuns={SHOWCASE_RUNS}
                  evalResults={SHOWCASE_RESULTS}
                  precomputedComparison={SHOWCASE_COMPARISON}
                />
              </div>
            )}

            {visitedTabs.includes('reports') && (
              <div style={slotStyle('reports')} className="absolute inset-0 overflow-hidden px-6 py-5">
                <ReportsView
                  user={SHOWCASE_USER}
                  project={activeProject}
                  ownerId={SHOWCASE_OWNER_UID}
                  canEdit={true}
                  evalRuns={SHOWCASE_RUNS}
                  evalResults={SHOWCASE_RESULTS}
                  savedReports={SHOWCASE_SAVED_REPORTS}
                  onSaveReport={noop}
                  precomputedReport={SHOWCASE_PRECOMPUTED_REPORT}
                />
              </div>
            )}
          </Suspense>
        </main>
      </div>

      {/* Live Drawers triggered strictly on click moments in Chapters 4 & 8 */}
      <Suspense fallback={null}>
        {timelineOpen && (
          <ProjectTimelineDrawer
            open={timelineOpen}
            project={activeProject}
            activities={SHOWCASE_ACTIVITIES}
            userRole="owner"
            onClose={noop}
            onRevertActivity={noopAsync}
          />
        )}
        {forensicsResult && (
          <ResultForensicsDrawer result={forensicsResult} onClose={noop} />
        )}
      </Suspense>
    </>
  );
});

FilmWorkspaceSurface.displayName = 'FilmWorkspaceSurface';

export interface ValenceWalkthroughFilmHandle {
  syncToTime: (timeSec: number) => void;
}

interface ValenceWalkthroughFilmProps {
  /** Authoritative 60fps playback clock (Web Audio + monotonic wall clock, zero React setState per frame). */
  audioRef?: React.RefObject<FilmPlaybackClock | null>;
  /** Optional static fallback time (used for non-audio snapshots/SSR). */
  currentTime?: number;
  className?: string;
  reserveLeftRail?: boolean;
  hideClosingLockup?: boolean;
  /** Direct DOM ref to active chapter's horizontal progress hairline (updated via scaleX at 60fps). */
  chapterProgressBarRef?: React.RefObject<HTMLSpanElement | null>;
  /** Direct DOM ref to modal scrubber fill bar (updated via scaleX at 60fps). */
  scrubberFillRef?: React.RefObject<HTMLDivElement | null>;
  durationSec?: number;
  onChapterChange?: (chapterIndex: number) => void;
  onClosingPitchChange?: (isInClosingPitch: boolean) => void;
  onSecondChange?: (wholeSec: number) => void;
  /** Fires once right after the closing narration finishes to begin the ~1s return transition. */
  onFilmComplete?: () => void;
}

interface DiscreteStageState {
  chapterIndex: number;
  activeTab: NavSection;
  timelineOpen: boolean;
  forensicsResultId: string | null;
}

export const ValenceWalkthroughFilm = forwardRef<
  ValenceWalkthroughFilmHandle,
  ValenceWalkthroughFilmProps
>(
  (
    {
      audioRef,
      currentTime = 0,
      className = '',
      reserveLeftRail = false,
      hideClosingLockup = false,
      chapterProgressBarRef,
      scrubberFillRef,
      durationSec = WALKTHROUGH_TOTAL_SEC,
      onChapterChange,
      onClosingPitchChange,
      onSecondChange,
      onFilmComplete,
    },
    ref
  ) => {
    const maskId = useId().replace(/:/g, '');
    const containerRef = useRef<HTMLDivElement | null>(null);
    const stageRef = useRef<HTMLDivElement | null>(null);

    // Imperative 60fps compositor DOM refs (mutated directly in rAF — zero React reconciliations)
    const cameraRef = useRef<HTMLDivElement | null>(null);
    const spotlightWrapRef = useRef<HTMLDivElement | null>(null);
    const spotlightMaskRectRef = useRef<SVGRectElement | null>(null);
    const spotlightBorderRectRef = useRef<SVGRectElement | null>(null);
    const cursorRef = useRef<HTMLDivElement | null>(null);
    const cursorHaloRef = useRef<HTMLDivElement | null>(null);
    const calloutRef = useRef<HTMLDivElement | null>(null);
    const openingVeilRef = useRef<HTMLDivElement | null>(null);
    const closingVeilInlineRef = useRef<HTMLDivElement | null>(null);
    const closingVeilOuterRef = useRef<HTMLDivElement | null>(null);

    const rippleDotRefs = useRef<(HTMLDivElement | null)[]>([]);
    const rippleRing1Refs = useRef<(HTMLDivElement | null)[]>([]);
    const rippleRing2Refs = useRef<(HTMLDivElement | null)[]>([]);

    const initialFrame = useMemo(
      () => computeFrame(currentTime, reserveLeftRail),
      // Only compute once on mount for initial render; live playback drives DOM via rAF
      // eslint-disable-next-line react-hooks/exhaustive-deps
      []
    );

    const [discrete, setDiscrete] = useState<DiscreteStageState>({
      chapterIndex: initialFrame.chapterIndex,
      activeTab: initialFrame.activeTab,
      timelineOpen: initialFrame.timelineOpen,
      forensicsResultId: initialFrame.forensicsResultId,
    });
    const [visitedTabs, setVisitedTabs] = useState<NavSection[]>(() => [initialFrame.activeTab]);

    const lastDiscreteRef = useRef<DiscreteStageState>(discrete);
    const lastClosingPitchRef = useRef<boolean>(initialFrame.isInClosingPitch);
    const lastWholeSecRef = useRef<number>(Math.floor(currentTime));
    const lastSpotRectKeyRef = useRef<string>('');
    const completionFiredRef = useRef<boolean>(false);

    // Keep callback & duration references mutable so applyFrameToDom and the rAF listener effect never tear down mid-playback
    const durationSecRef = useRef(durationSec);
    const onChapterChangeRef = useRef(onChapterChange);
    const onClosingPitchChangeRef = useRef(onClosingPitchChange);
    const onSecondChangeRef = useRef(onSecondChange);
    const onFilmCompleteRef = useRef(onFilmComplete);
    durationSecRef.current = durationSec;
    onChapterChangeRef.current = onChapterChange;
    onClosingPitchChangeRef.current = onClosingPitchChange;
    onSecondChangeRef.current = onSecondChange;
    onFilmCompleteRef.current = onFilmComplete;

    const ensureLoopRef = useRef<() => void>(() => {});

    // Pre-warm remaining workspace view chunks gently once the film stage mounts so chapter seeks are instant
    useEffect(() => {
      const idleWin = window as unknown as {
        requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
        cancelIdleCallback?: (id: number) => void;
      };
      if (typeof idleWin.requestIdleCallback === 'function') {
        const id = idleWin.requestIdleCallback(() => prefetchWalkthroughTabChunks(), { timeout: 600 });
        return () => idleWin.cancelIdleCallback?.(id);
      }
      const timer = window.setTimeout(() => prefetchWalkthroughTabChunks(), 200);
      return () => window.clearTimeout(timer);
    }, []);

    // ResizeObserver updates stage scale directly via DOM transform — zero React state churn on resize
    useEffect(() => {
      const el = containerRef.current;
      const stage = stageRef.current;
      if (!el || !stage) return;

      const updateScale = () => {
        const w = el.clientWidth;
        const h = el.clientHeight;
        if (w > 0 && h > 0) {
          const scale = Math.min(w / STAGE_W, h / STAGE_H);
          stage.style.transform = `scale(${scale})`;
        }
      };

      updateScale();
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    const applyFrameToDom = useCallback(
      (tSec: number) => {
        const f = computeFrame(tSec, reserveLeftRail);

        // 1. Discrete state sync (runs ~12 times in 3 minutes instead of 10,800 times!)
        const prev = lastDiscreteRef.current;
        if (
          prev.chapterIndex !== f.chapterIndex ||
          prev.activeTab !== f.activeTab ||
          prev.timelineOpen !== f.timelineOpen ||
          prev.forensicsResultId !== f.forensicsResultId
        ) {
          const nextDiscrete: DiscreteStageState = {
            chapterIndex: f.chapterIndex,
            activeTab: f.activeTab,
            timelineOpen: f.timelineOpen,
            forensicsResultId: f.forensicsResultId,
          };
          lastDiscreteRef.current = nextDiscrete;
          setDiscrete(nextDiscrete);
          setVisitedTabs((curr) =>
            curr.includes(f.activeTab) ? curr : [...curr, f.activeTab]
          );
          if (prev.chapterIndex !== f.chapterIndex) {
            onChapterChangeRef.current?.(f.chapterIndex);
          }
        }

        if (lastClosingPitchRef.current !== f.isInClosingPitch) {
          lastClosingPitchRef.current = f.isInClosingPitch;
          onClosingPitchChangeRef.current?.(f.isInClosingPitch);
        }

        if (tSec < LANDING_AUTO_EXIT_SEC - 1.5) {
          completionFiredRef.current = false;
        } else if (tSec >= LANDING_AUTO_EXIT_SEC && !completionFiredRef.current) {
          completionFiredRef.current = true;
          onFilmCompleteRef.current?.();
        }

        const wholeSec = Math.floor(Math.max(0, tSec));
        if (lastWholeSecRef.current !== wholeSec) {
          lastWholeSecRef.current = wholeSec;
          onSecondChangeRef.current?.(wholeSec);
        }

        // 2. External 60fps progress bars updated via GPU scaleX (zero layout reflow)
        if (chapterProgressBarRef?.current) {
          chapterProgressBarRef.current.style.transform = `scaleX(${f.chapterProgress.toFixed(4)})`;
        }
        if (scrubberFillRef?.current) {
          const totalDur = durationSecRef.current;
          const totalRatio = totalDur > 0 ? clamp(tSec / totalDur, 0, 1) : 0;
          scrubberFillRef.current.style.transform = `scaleX(${totalRatio.toFixed(4)})`;
        }

        // 3. Cinema Camera Container (GPU translate3d + scale)
        if (cameraRef.current) {
          cameraRef.current.style.transform = `translate3d(${f.cameraTx.toFixed(2)}px, ${f.cameraTy.toFixed(2)}px, 0) scale(${f.cameraScale.toFixed(5)})`;
        }

        // 4. Spotlight Mask & Dimming Layer
        if (spotlightWrapRef.current) {
          const visible = Boolean(f.spotlightRect && f.spotlightOpacity > 0.008);
          spotlightWrapRef.current.style.opacity = visible ? f.spotlightOpacity.toFixed(3) : '0';
          spotlightWrapRef.current.style.visibility = visible ? 'visible' : 'hidden';

          if (f.spotlightRect) {
            const r = f.spotlightRect;
            const rectKey = `${r.x},${r.y},${r.w},${r.h}`;
            if (lastSpotRectKeyRef.current !== rectKey) {
              lastSpotRectKeyRef.current = rectKey;
              if (spotlightMaskRectRef.current) {
                spotlightMaskRectRef.current.setAttribute('x', String(r.x));
                spotlightMaskRectRef.current.setAttribute('y', String(r.y));
                spotlightMaskRectRef.current.setAttribute('width', String(r.w));
                spotlightMaskRectRef.current.setAttribute('height', String(r.h));
              }
              if (spotlightBorderRectRef.current) {
                spotlightBorderRectRef.current.setAttribute('x', String(r.x));
                spotlightBorderRectRef.current.setAttribute('y', String(r.y));
                spotlightBorderRectRef.current.setAttribute('width', String(r.w));
                spotlightBorderRectRef.current.setAttribute('height', String(r.h));
              }
            }
          }
        }

        // 5. Sculpted Obsidian-Platinum Cursor (pure GPU translate3d + scale)
        if (cursorRef.current) {
          if (f.cursorVisible) {
            const s = 1 - f.cursorPress * 0.14;
            cursorRef.current.style.visibility = 'visible';
            cursorRef.current.style.opacity = '1';
            cursorRef.current.style.transform = `translate3d(${(f.cursorX - 3).toFixed(2)}px, ${(f.cursorY - 3).toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
          } else {
            cursorRef.current.style.opacity = '0';
            cursorRef.current.style.visibility = 'hidden';
          }
        }
        if (cursorHaloRef.current && f.cursorVisible) {
          const hs = 1 - f.cursorPress * 0.23;
          cursorHaloRef.current.style.opacity = (0.32 + f.cursorPress * 0.35).toFixed(3);
          cursorHaloRef.current.style.transform = `translate3d(-50%, -50%, 0) scale(${hs.toFixed(4)})`;
        }

        // 6. Dual Concentric White Click Ripples (fixed GPU pool — zero DOM mount/unmount or layout reflow)
        for (let i = 0; i < RIPPLE_SLOTS; i++) {
          const rp = f.ripples[i];
          const dotEl = rippleDotRefs.current[i];
          const ring1El = rippleRing1Refs.current[i];
          const ring2El = rippleRing2Refs.current[i];

          if (!rp) {
            if (dotEl && dotEl.style.visibility !== 'hidden') {
              dotEl.style.visibility = 'hidden';
              dotEl.style.opacity = '0';
            }
            if (ring1El && ring1El.style.visibility !== 'hidden') {
              ring1El.style.visibility = 'hidden';
              ring1El.style.opacity = '0';
            }
            if (ring2El && ring2El.style.visibility !== 'hidden') {
              ring2El.style.visibility = 'hidden';
              ring2El.style.opacity = '0';
            }
            continue;
          }

          const p1 = clamp(rp.elapsed / 0.62, 0, 1);
          const p2 = clamp((rp.elapsed - 0.11) / 0.68, 0, 1);
          const dotFade = clamp(1 - rp.elapsed / 0.18, 0, 1);
          const e1 = easeOutCubic(p1);
          const e2 = easeOutCubic(p2);

          if (dotEl) {
            if (dotFade > 0.01) {
              const dotScale = (10 + (1 - dotFade) * 6) / 16;
              dotEl.style.visibility = 'visible';
              dotEl.style.opacity = (dotFade * 0.85).toFixed(3);
              dotEl.style.transform = `translate3d(${rp.x}px, ${rp.y}px, 0) translate(-50%, -50%) scale(${dotScale.toFixed(4)})`;
            } else {
              dotEl.style.visibility = 'hidden';
              dotEl.style.opacity = '0';
            }
          }

          if (ring1El) {
            if (p1 < 1) {
              const s1 = (12 + e1 * 56) / 68;
              ring1El.style.visibility = 'visible';
              ring1El.style.opacity = ((1 - p1) * 0.95).toFixed(3);
              ring1El.style.transform = `translate3d(${rp.x}px, ${rp.y}px, 0) translate(-50%, -50%) scale(${s1.toFixed(4)})`;
            } else {
              ring1El.style.visibility = 'hidden';
              ring1El.style.opacity = '0';
            }
          }

          if (ring2El) {
            if (rp.elapsed >= 0.11 && p2 < 1) {
              const s2 = (14 + e2 * 78) / 92;
              ring2El.style.visibility = 'visible';
              ring2El.style.opacity = ((1 - p2) * 0.72).toFixed(3);
              ring2El.style.transform = `translate3d(${rp.x}px, ${rp.y}px, 0) translate(-50%, -50%) scale(${s2.toFixed(4)})`;
            } else {
              ring2El.style.visibility = 'hidden';
              ring2El.style.opacity = '0';
            }
          }
        }

        // 7. Unzoomed Editorial Callout Label (pure GPU translate3d + opacity, no expensive backdrop-blur)
        if (calloutRef.current) {
          if (f.chapter.callout && f.screenSpotlightRect && f.calloutOpacity > 0.008) {
            const coords = getCalloutCoords(
              f.screenSpotlightRect,
              f.chapter.callout.placement,
              reserveLeftRail
            );
            const slideY = (1 - f.calloutOpacity) * 8;
            calloutRef.current.style.visibility = 'visible';
            calloutRef.current.style.opacity = f.calloutOpacity.toFixed(3);
            calloutRef.current.style.transform = `translate3d(${coords.left.toFixed(1)}px, ${(coords.top + slideY).toFixed(1)}px, 0)`;
          } else {
            calloutRef.current.style.visibility = 'hidden';
            calloutRef.current.style.opacity = '0';
          }
        }

        // 8. Opening & Closing Obsidian Veils
        if (openingVeilRef.current) {
          const showOpen = f.openingVeilOpacity > 0.008;
          openingVeilRef.current.style.visibility = showOpen ? 'visible' : 'hidden';
          openingVeilRef.current.style.opacity = showOpen ? f.openingVeilOpacity.toFixed(3) : '0';
        }
        if (closingVeilInlineRef.current) {
          const showClose = !hideClosingLockup && f.closingVeilOpacity > 0.008;
          closingVeilInlineRef.current.style.visibility = showClose ? 'visible' : 'hidden';
          closingVeilInlineRef.current.style.opacity = showClose ? f.closingVeilOpacity.toFixed(3) : '0';
        }
        if (closingVeilOuterRef.current) {
          const showOuter = hideClosingLockup && f.closingVeilOpacity > 0.008;
          closingVeilOuterRef.current.style.visibility = showOuter ? 'visible' : 'hidden';
          closingVeilOuterRef.current.style.opacity = showOuter ? f.closingVeilOpacity.toFixed(3) : '0';
        }
      },
      [reserveLeftRail, hideClosingLockup, chapterProgressBarRef, scrubberFillRef]
    );

    useImperativeHandle(
      ref,
      () => ({
        syncToTime: (timeSec: number) => {
          applyFrameToDom(timeSec);
          ensureLoopRef.current();
        },
      }),
      [applyFrameToDom]
    );

    // Sync static prop when no live audioRef is supplied (e.g. snapshots/tests)
    useEffect(() => {
      if (!audioRef) {
        applyFrameToDom(currentTime);
      }
    }, [audioRef, currentTime, applyFrameToDom]);

    // Self-contained, self-healing 60fps rAF loop attached directly to audioRef playback events
    useEffect(() => {
      if (!audioRef) return;
      const audio = audioRef.current;
      if (!audio) return;

      let rafId: number | null = null;
      let running = false;

      const tick = () => {
        if (!running) return;
        applyFrameToDom(audio.currentTime);
        if (!audio.paused && !audio.ended) {
          rafId = window.requestAnimationFrame(tick);
        } else {
          running = false;
          rafId = null;
        }
      };

      const startLoop = () => {
        if (running) return;
        running = true;
        rafId = window.requestAnimationFrame(tick);
      };

      const stopLoop = () => {
        running = false;
        if (rafId !== null) {
          window.cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const ensureRunning = () => {
        if (!audio.paused && !audio.ended) {
          startLoop();
        }
      };
      ensureLoopRef.current = ensureRunning;

      const handleSyncEvent = () => {
        applyFrameToDom(audio.currentTime);
        ensureRunning();
      };

      audio.addEventListener('play', startLoop);
      audio.addEventListener('playing', startLoop);
      audio.addEventListener('pause', stopLoop);
      audio.addEventListener('ended', stopLoop);
      audio.addEventListener('seeked', handleSyncEvent);
      audio.addEventListener('canplay', handleSyncEvent);
      audio.addEventListener('timeupdate', handleSyncEvent);

      // Paint initial frame immediately & start if already playing
      applyFrameToDom(audio.currentTime);
      ensureRunning();

      return () => {
        ensureLoopRef.current = () => {};
        stopLoop();
        audio.removeEventListener('play', startLoop);
        audio.removeEventListener('playing', startLoop);
        audio.removeEventListener('pause', stopLoop);
        audio.removeEventListener('ended', stopLoop);
        audio.removeEventListener('seeked', handleSyncEvent);
        audio.removeEventListener('canplay', handleSyncEvent);
        audio.removeEventListener('timeupdate', handleSyncEvent);
      };
    }, [audioRef, applyFrameToDom]);

    const activeChapter = FILM_STORYBOARD[discrete.chapterIndex] ?? FILM_STORYBOARD[0];
    const initSpot = activeChapter.spotlightRect ?? { x: 0, y: 0, w: 0, h: 0 };

    return (
      <div
        ref={containerRef}
        className={`relative w-full h-full bg-[#050608] overflow-hidden flex items-center justify-center select-none ${className}`}
      >
        {/* Uniformly scaled 1440x900 authentic Valence stage */}
        <div
          ref={stageRef}
          style={{
            width: STAGE_W,
            height: STAGE_H,
            transform: 'scale(0.65)',
            transformOrigin: 'center center',
            contain: 'strict',
          }}
          className="relative shrink-0 overflow-hidden bg-[#090A0D] shadow-[0_32px_120px_rgba(0,0,0,0.95)]"
        >
          {/* Dynamic Cinema Camera Container (Zoom-In to Clicked Region + Smooth Pull-Back) */}
          <div
            ref={cameraRef}
            style={{
              transform: `translate3d(${initialFrame.cameraTx}px, ${initialFrame.cameraTy}px, 0) scale(${initialFrame.cameraScale})`,
              transformOrigin: 'center center',
              willChange: 'transform',
            }}
            className="relative w-full h-full flex bg-[#090A0D] text-[#F5F7FA] pointer-events-none"
          >
            <FilmWorkspaceSurface
              activeTab={discrete.activeTab}
              visitedTabs={visitedTabs}
              timelineOpen={discrete.timelineOpen}
              forensicsResultId={discrete.forensicsResultId}
            />

            {/* Tour-Guide Spotlight Dimming Cutout Mask */}
            <div
              ref={spotlightWrapRef}
              aria-hidden="true"
              style={{
                opacity: initialFrame.spotlightOpacity,
                visibility: initialFrame.spotlightRect && initialFrame.spotlightOpacity > 0.008 ? 'visible' : 'hidden',
                willChange: 'opacity',
              }}
              className="absolute inset-0 z-40 pointer-events-none"
            >
              <svg width={STAGE_W} height={STAGE_H} className="block w-full h-full">
                <defs>
                  <mask id={`valence-film-mask-${maskId}`}>
                    <rect x={0} y={0} width={STAGE_W} height={STAGE_H} fill="white" />
                    <rect
                      ref={spotlightMaskRectRef}
                      x={initSpot.x}
                      y={initSpot.y}
                      width={initSpot.w}
                      height={initSpot.h}
                      rx={16}
                      ry={16}
                      fill="black"
                    />
                  </mask>
                </defs>
                <rect
                  x={0}
                  y={0}
                  width={STAGE_W}
                  height={STAGE_H}
                  fill="rgba(4, 5, 8, 0.72)"
                  mask={`url(#valence-film-mask-${maskId})`}
                />
                <rect
                  ref={spotlightBorderRectRef}
                  x={initSpot.x}
                  y={initSpot.y}
                  width={initSpot.w}
                  height={initSpot.h}
                  rx={16}
                  ry={16}
                  fill="none"
                  stroke="rgba(16, 185, 129, 0.62)"
                  strokeWidth={2}
                />
              </svg>
            </div>

            {/* Dual Concentric White Click Ripples — Fixed GPU-Composited Pool (Zero Layout Reflow) */}
            {Array.from({ length: RIPPLE_SLOTS }).map((_, idx) => (
              <React.Fragment key={idx}>
                <div
                  ref={(el) => {
                    rippleDotRefs.current[idx] = el;
                  }}
                  aria-hidden="true"
                  style={{
                    left: 0,
                    top: 0,
                    width: 16,
                    height: 16,
                    opacity: 0,
                    visibility: 'hidden',
                    willChange: 'transform, opacity',
                    boxShadow: '0 0 14px rgba(255, 255, 255, 0.9)',
                  }}
                  className="absolute z-50 rounded-full bg-white pointer-events-none"
                />
                <div
                  ref={(el) => {
                    rippleRing1Refs.current[idx] = el;
                  }}
                  aria-hidden="true"
                  style={{
                    left: 0,
                    top: 0,
                    width: 68,
                    height: 68,
                    opacity: 0,
                    visibility: 'hidden',
                    willChange: 'transform, opacity',
                    boxShadow: '0 0 16px rgba(255, 255, 255, 0.45)',
                  }}
                  className="absolute z-50 rounded-full border-2 border-white bg-white/[0.06] pointer-events-none"
                />
                <div
                  ref={(el) => {
                    rippleRing2Refs.current[idx] = el;
                  }}
                  aria-hidden="true"
                  style={{
                    left: 0,
                    top: 0,
                    width: 92,
                    height: 92,
                    opacity: 0,
                    visibility: 'hidden',
                    willChange: 'transform, opacity',
                    boxShadow: '0 0 12px rgba(255, 255, 255, 0.28)',
                  }}
                  className="absolute z-50 rounded-full border border-white/90 pointer-events-none"
                />
              </React.Fragment>
            ))}

            {/* Sculpted Luxury Obsidian-Platinum Animated Cursor (GPU translate3d + scale) */}
            <div
              ref={cursorRef}
              aria-hidden="true"
              style={{
                left: 0,
                top: 0,
                opacity: initialFrame.cursorVisible ? 1 : 0,
                visibility: initialFrame.cursorVisible ? 'visible' : 'hidden',
                transform: `translate3d(${initialFrame.cursorX - 3}px, ${initialFrame.cursorY - 3}px, 0) scale(1)`,
                transformOrigin: '3px 3px',
                willChange: 'transform, opacity',
              }}
              className="absolute z-[60] pointer-events-none"
            >
              {/* Soft ambient platinum spotlight halo behind tip */}
              <div
                ref={cursorHaloRef}
                style={{
                  width: 34,
                  height: 34,
                  left: 3,
                  top: 3,
                  transform: 'translate3d(-50%, -50%, 0) scale(1)',
                  opacity: 0.32,
                  willChange: 'transform, opacity',
                  background:
                    'radial-gradient(circle, rgba(255,255,255,0.65) 0%, rgba(255,255,255,0.16) 45%, transparent 72%)',
                }}
                className="absolute rounded-full"
              />

              <svg
                width="34"
                height="38"
                viewBox="0 0 34 38"
                fill="none"
                style={{
                  filter: 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.85))',
                }}
              >
                <defs>
                  <linearGradient
                    id={`cursor-body-${maskId}`}
                    x1="3"
                    y1="3"
                    x2="26"
                    y2="30"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#1D222D" />
                    <stop offset="48%" stopColor="#0E1118" />
                    <stop offset="100%" stopColor="#06070A" />
                  </linearGradient>
                  <linearGradient
                    id={`cursor-rim-${maskId}`}
                    x1="3"
                    y1="2"
                    x2="27"
                    y2="26"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="#FFFFFF" />
                    <stop offset="45%" stopColor="#D7DEE9" />
                    <stop offset="100%" stopColor="#8591A6" />
                  </linearGradient>
                  <linearGradient
                    id={`cursor-facet-${maskId}`}
                    x1="5"
                    y1="5"
                    x2="15"
                    y2="26"
                    gradientUnits="userSpaceOnUse"
                  >
                    <stop offset="0%" stopColor="rgba(255,255,255,0.42)" />
                    <stop offset="100%" stopColor="rgba(255,255,255,0.02)" />
                  </linearGradient>
                </defs>

                <path
                  d="M3.2 2.8L28.6 15.9C29.4 16.3 29.2 17.5 28.3 17.7L17.4 20.1C16.6 20.3 15.9 20.9 15.6 21.7L11.4 32.1C11.0 33.0 9.7 32.9 9.5 31.9L3.2 2.8Z"
                  fill={`url(#cursor-body-${maskId})`}
                  stroke={`url(#cursor-rim-${maskId})`}
                  strokeWidth="1.7"
                  strokeLinejoin="round"
                />
                <path
                  d="M5.1 5.6L10.3 28.7L14.1 19.4L5.1 5.6Z"
                  fill={`url(#cursor-facet-${maskId})`}
                />
                <path
                  d="M4.6 4.7L15.4 19.1"
                  stroke="rgba(255,255,255,0.55)"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
                <circle cx="3.6" cy="3.3" r="1.5" fill="#FFFFFF" />
              </svg>
            </div>
          </div>

          {/* Unzoomed Floating Editorial Callout Label (crisp obsidian glass without heavy per-frame backdrop-blur) */}
          <div
            ref={calloutRef}
            style={{
              left: 0,
              top: 0,
              width: 340,
              opacity: 0,
              visibility: 'hidden',
              willChange: 'transform, opacity',
            }}
            className="absolute z-[65] rounded-xl bg-[#0B0D12]/[0.96] border border-white/[0.18] px-4 py-3.5 shadow-[0_24px_64px_rgba(0,0,0,0.92),inset_0_1px_0_rgba(255,255,255,0.09)] pointer-events-none"
          >
            {activeChapter.callout && (
              <>
                <div className="text-[10.5px] font-mono uppercase tracking-[0.2em] text-emerald-400">
                  {activeChapter.callout.eyebrow}
                </div>
                <div className="font-luxury text-[19px] text-white leading-snug mt-1">
                  {activeChapter.callout.title}
                </div>
                <p className="text-[12.5px] leading-relaxed text-[#B8C0CE] mt-1">
                  {activeChapter.callout.subtitle}
                </p>
              </>
            )}
          </div>

          {/* Opening Obsidian Title Veil */}
          <div
            ref={openingVeilRef}
            style={{
              opacity: initialFrame.openingVeilOpacity,
              visibility: initialFrame.openingVeilOpacity > 0.008 ? 'visible' : 'hidden',
              willChange: 'opacity',
            }}
            className="absolute inset-0 z-[70] bg-[#07080B] flex flex-col items-center justify-center text-center px-12 pointer-events-none"
          >
            <div className="w-12 h-[2px] bg-emerald-400/90 mb-5" />
            <div className="text-[13px] font-mono uppercase tracking-[0.34em] text-[#9BA3B2]">
              AI Agent Evaluation &amp; Assurance Studio
            </div>
            <div className="font-luxury text-[96px] text-white leading-none tracking-[0.02em] mt-4">
              Valence
            </div>
            <div className="w-48 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent my-6" />
            <div className="font-luxury italic text-[24px] text-[#D7DCE5]">
              Evaluate. Validate. Deploy with Confidence.
            </div>
          </div>

          {/* Closing Obsidian Brand Signature (only rendered inline when not handed off to LandingView) */}
          {!hideClosingLockup && (
            <div
              ref={closingVeilInlineRef}
              style={{
                opacity: initialFrame.closingVeilOpacity,
                visibility: initialFrame.closingVeilOpacity > 0.008 ? 'visible' : 'hidden',
                willChange: 'opacity',
              }}
              className="absolute inset-0 z-[70] bg-[#07080B]/[0.96] flex flex-col items-center justify-center text-center px-12 pointer-events-none"
            >
              <div className="text-[12px] font-mono uppercase tracking-[0.32em] text-emerald-400">
                Audit-Ready Assurance
              </div>
              <div className="font-luxury text-[104px] text-white leading-none tracking-[0.02em] mt-3">
                Valence
              </div>
              <div className="w-56 h-px bg-gradient-to-r from-transparent via-white/35 to-transparent my-6" />
              <div className="font-luxury italic text-[26px] text-[#E4E7EE]">
                Evaluate. Validate. Deploy with Confidence.
              </div>
            </div>
          )}
        </div>

        {/* Full-viewport seamless obsidian closing veil matching LandingView's exact canvas */}
        {hideClosingLockup && (
          <div
            ref={closingVeilOuterRef}
            aria-hidden="true"
            style={{
              opacity: initialFrame.closingVeilOpacity,
              visibility: initialFrame.closingVeilOpacity > 0.008 ? 'visible' : 'hidden',
              willChange: 'opacity',
            }}
            className="absolute inset-0 z-[70] bg-[#090A0D] pointer-events-none"
          />
        )}
      </div>
    );
  }
);

ValenceWalkthroughFilm.displayName = 'ValenceWalkthroughFilm';
