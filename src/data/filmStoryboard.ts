import type { NavSection } from '../types/assurance';

export const WALKTHROUGH_AUDIO_URL = '/media/valence-walkthrough-audio.m4a';
export const WALKTHROUGH_TOTAL_SEC = 182.27;
export const WALKTHROUGH_SPEECH_END_SEC = 181.12;
export const CLOSING_VEIL_START_SEC = WALKTHROUGH_TOTAL_SEC - 4.8;
/** Triggers smooth landing reveal ~0.45s after narration ends so total conclusion transition completes in ~1.0s */
export const LANDING_AUTO_EXIT_SEC = WALKTHROUGH_SPEECH_END_SEC + 0.45;

export interface RectBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FilmChapter {
  index: string;
  id: string;
  label: string;
  tab: NavSection;
  startSec: number;
  endSec: number;
  clickTabSec: number | null;
  clickFocusSec: number | null;
  zoomInSec: number | null;
  zoomOutSec: number | null;
  /** Logical 1440x900 coordinates of sidebar tab or top-bar button clicked to navigate */
  tabClickPos: { x: number; y: number } | null;
  /** Logical 1440x900 spotlight rectangle for the primary feature explained in this chapter */
  spotlightRect: RectBox | null;
  /** Camera zoom target when focused on spotlightRect */
  zoomScale: number;
  /** Minimal floating callout label displayed beside the spotlighted element */
  callout: {
    eyebrow: string;
    title: string;
    subtitle: string;
    placement: 'right' | 'left' | 'bottom' | 'top';
  } | null;
  /** Optional interactive drawer states synced to chapter choreography */
  openTimelineDrawer?: boolean;
  openForensicsResultId?: string;
}

/**
 * Exact 10-chapter choreography synchronized to public/media/valence-walkthrough-audio.m4a
 * Logical stage coordinates: 1440 x 900 (Sidebar width = 232px, Topbar height = 56px)
 */
export const FILM_STORYBOARD: FilmChapter[] = [
  {
    index: '01',
    id: '01_open',
    label: 'Overview',
    tab: 'dashboard',
    startSec: 0,
    endSec: 12.36,
    clickTabSec: null,
    clickFocusSec: null,
    zoomInSec: null,
    zoomOutSec: null,
    tabClickPos: null,
    spotlightRect: null,
    zoomScale: 1,
    callout: null,
  },
  {
    index: '02',
    id: '02_dashboard',
    label: 'Dashboard',
    tab: 'dashboard',
    startSec: 12.36,
    endSec: 29.36,
    clickTabSec: null,
    clickFocusSec: 13.71,
    zoomInSec: 13.91,
    zoomOutSec: 28.01,
    tabClickPos: null,
    spotlightRect: { x: 256, y: 296, w: 1152, h: 382 },
    zoomScale: 1.14,
    callout: {
      eyebrow: '01 · Dashboard',
      title: 'Live Assurance Command Center',
      subtitle: 'Track overall quality, pass rates, trend curves, and category health at a glance.',
      placement: 'top',
    },
  },
  {
    index: '03',
    id: '03_projects',
    label: 'Projects',
    tab: 'projects',
    startSec: 29.36,
    endSec: 47.52,
    clickTabSec: 29.91,
    clickFocusSec: 31.71,
    zoomInSec: 31.91,
    zoomOutSec: 46.17,
    tabClickPos: { x: 112, y: 128 },
    spotlightRect: { x: 256, y: 142, w: 720, h: 310 },
    zoomScale: 1.22,
    callout: {
      eyebrow: '02 · Projects & Roles',
      title: 'Versioned Agents & Team Access',
      subtitle: 'Manage system prompts, policy rules, and Owner, Editor, or Viewer permissions.',
      placement: 'right',
    },
  },
  {
    index: '04',
    id: '04_timeline',
    label: 'Live & Revert',
    tab: 'projects',
    startSec: 47.52,
    endSec: 65.57,
    clickTabSec: 48.07,
    clickFocusSec: 49.87,
    zoomInSec: 50.07,
    zoomOutSec: 64.22,
    tabClickPos: { x: 1148, y: 28 },
    spotlightRect: { x: 960, y: 58, w: 464, h: 490 },
    zoomScale: 1.2,
    callout: {
      eyebrow: '03 · Real-Time Sync',
      title: 'Live Presence & 3-Step Revert',
      subtitle: 'See teammates online live and roll back any of the last 3 saved edits instantly.',
      placement: 'left',
    },
    openTimelineDrawer: true,
  },
  {
    index: '05',
    id: '05_traces',
    label: 'Trace Explorer',
    tab: 'traces',
    startSec: 65.57,
    endSec: 84.63,
    clickTabSec: 66.12,
    clickFocusSec: 67.92,
    zoomInSec: 68.12,
    zoomOutSec: 83.28,
    tabClickPos: { x: 112, y: 170 },
    spotlightRect: { x: 640, y: 148, w: 766, h: 470 },
    zoomScale: 1.2,
    callout: {
      eyebrow: '04 · Trace Explorer',
      title: 'Validated Logs & Tool Timelines',
      subtitle: 'Inspect imported JSON turns, schema checks, and exact tool call arguments.',
      placement: 'left',
    },
  },
  {
    index: '06',
    id: '06_tests',
    label: 'Test Cases',
    tab: 'test_cases',
    startSec: 84.63,
    endSec: 105.63,
    clickTabSec: 85.18,
    clickFocusSec: 86.98,
    zoomInSec: 87.18,
    zoomOutSec: 104.28,
    tabClickPos: { x: 112, y: 212 },
    spotlightRect: { x: 256, y: 196, w: 1148, h: 350 },
    zoomScale: 1.14,
    callout: {
      eyebrow: '05 · Test Cases',
      title: 'Golden & Adversarial Suites',
      subtitle: 'Synthesize and approve privacy, prompt-injection, and policy stress cases.',
      placement: 'bottom',
    },
  },
  {
    index: '07',
    id: '07_run',
    label: 'Run Evaluations',
    tab: 'runner',
    startSec: 105.63,
    endSec: 121.5,
    clickTabSec: 106.18,
    clickFocusSec: 107.98,
    zoomInSec: 108.18,
    zoomOutSec: 120.15,
    tabClickPos: { x: 112, y: 254 },
    spotlightRect: { x: 256, y: 152, w: 720, h: 372 },
    zoomScale: 1.22,
    callout: {
      eyebrow: '06 · Run Evaluations',
      title: 'Deterministic + Isolated AI Judge',
      subtitle: 'Select any agent build and approved suite to score behavior automatically.',
      placement: 'right',
    },
  },
  {
    index: '08',
    id: '08_results',
    label: 'Results',
    tab: 'results',
    startSec: 121.5,
    endSec: 141.46,
    clickTabSec: 122.05,
    clickFocusSec: 123.85,
    zoomInSec: 124.05,
    zoomOutSec: 140.11,
    tabClickPos: { x: 112, y: 296 },
    spotlightRect: { x: 860, y: 64, w: 564, h: 620 },
    zoomScale: 1.18,
    callout: {
      eyebrow: '07 · Results & Forensics',
      title: '6-Dimension Judge Breakdown',
      subtitle: 'Pinpoint exact rule failures, latency, and rubric scores for every case.',
      placement: 'left',
    },
    openForensicsResultId: 'res_v2_03',
  },
  {
    index: '09',
    id: '09_comparisons',
    label: 'Comparisons',
    tab: 'comparisons',
    startSec: 141.46,
    endSec: 160.0,
    clickTabSec: 142.01,
    clickFocusSec: 143.81,
    zoomInSec: 144.01,
    zoomOutSec: 158.65,
    tabClickPos: { x: 112, y: 338 },
    spotlightRect: { x: 256, y: 196, w: 1148, h: 368 },
    zoomScale: 1.14,
    callout: {
      eyebrow: '08 · Comparisons',
      title: 'Side-by-Side Regression Diffs',
      subtitle: 'Compare baseline vs. candidate versions to catch silent regressions early.',
      placement: 'bottom',
    },
  },
  {
    index: '10',
    id: '10_reports',
    label: 'Reports',
    tab: 'reports',
    startSec: 160.0,
    endSec: 182.27,
    clickTabSec: 160.55,
    clickFocusSec: 162.35,
    zoomInSec: 162.55,
    zoomOutSec: 179.67,
    tabClickPos: { x: 112, y: 380 },
    spotlightRect: { x: 256, y: 146, w: 1148, h: 360 },
    zoomScale: 1.14,
    callout: {
      eyebrow: '09 · Assurance Reports',
      title: 'Audit-Ready & Protected PDFs',
      subtitle: 'Export executive summaries and password-protected assurance proofs.',
      placement: 'bottom',
    },
  },
];
