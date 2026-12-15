import React, { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Download,
  FileJson,
  FolderPlus,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  User,
  Wrench,
} from 'lucide-react';
import { validateTracesApi } from '../lib/api';
import { analyzeTraceUploadIntegrity } from '../lib/traceIntegrity';
import {
  DOMAIN_LABELS,
  type Project,
  type Trace,
  type TraceDomain,
} from '../types/assurance';

interface TraceExplorerViewProps {
  traces: Trace[];
  activeProject: Project | undefined;
  activeProjectId: string;
  ownerId: string;
  canEdit?: boolean;
  generatingTests: boolean;
  onImportTraces: (traces: Trace[]) => void;
  onGenerateTests: (traces: Trace[]) => Promise<void>;
  onGoToProjects: () => void;
}

export const TraceExplorerView: React.FC<TraceExplorerViewProps> = ({
  traces,
  activeProject,
  activeProjectId,
  ownerId,
  canEdit = true,
  generatingTests,
  onImportTraces,
  onGenerateTests,
  onGoToProjects,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState('');
  const [domainFilter, setDomainFilter] = useState<TraceDomain | 'all'>('all');
  const [selectedTraceId, setSelectedTraceId] = useState<string>(traces[0]?.id ?? '');
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  // Upload & Validation drawer state
  const [showUploadPanel, setShowUploadPanel] = useState(false);
  const [uploadFileName, setUploadFileName] = useState('');
  const [validationErrors, setValidationErrors] = useState<{ path: string; message: string }[]>([]);
  const [validatedCandidates, setValidatedCandidates] = useState<Trace[]>([]);
  const [validating, setValidating] = useState(false);

  // On-demand O(N) duplicate integrity check against active project traces (zero idle RAM/CPU)
  const integrityReport = useMemo(() => {
    if (validatedCandidates.length === 0) return null;
    return analyzeTraceUploadIntegrity(validatedCandidates, traces, uploadFileName);
  }, [validatedCandidates, traces, uploadFileName]);

  const filteredTraces = useMemo(() => {
    const q = search.trim().toLowerCase();
    return traces.filter((t) => {
      if (domainFilter !== 'all' && t.domain !== domainFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.tags.some((tag) => tag.toLowerCase().includes(q)) ||
        t.messages.some((m) => m.content.toLowerCase().includes(q))
      );
    });
  }, [traces, search, domainFilter]);

  const activeTrace =
    filteredTraces.find((t) => t.id === selectedTraceId) ?? filteredTraces[0] ?? null;

  const runValidation = async (payload: unknown, fileName: string) => {
    if (!activeProjectId) return;
    setValidating(true);
    setUploadFileName(fileName);
    setValidationErrors([]);
    setValidatedCandidates([]);
    try {
      const res = await validateTracesApi(payload, activeProjectId, ownerId, fileName);
      if (res.valid) {
        setValidatedCandidates(res.normalizedTraces);
      } else {
        setValidationErrors(res.errors);
        if (res.normalizedTraces.length > 0) {
          setValidatedCandidates(res.normalizedTraces);
        }
      }
    } catch (err) {
      setValidationErrors([
        { path: '$', message: err instanceof Error ? err.message : 'Validation request failed.' },
      ]);
    } finally {
      setValidating(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setShowUploadPanel(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      await runValidation(parsed, file.name);
    } catch (err) {
      setUploadFileName(file.name);
      setValidatedCandidates([]);
      setValidationErrors([
        {
          path: 'JSON.parse',
          message: `Malformed JSON syntax: ${err instanceof Error ? err.message : 'Unable to parse file.'}`,
        },
      ]);
    }
    e.target.value = '';
  };

  const toggleChecked = (id: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmImport = () => {
    if (!integrityReport || integrityReport.uniqueTraces.length === 0) return;
    onImportTraces(integrityReport.uniqueTraces);
    setSelectedTraceId(integrityReport.uniqueTraces[0].id);
    setValidatedCandidates([]);
    setValidationErrors([]);
    setShowUploadPanel(false);
  };

  const handleGenerateSelected = async () => {
    const chosen =
      checkedIds.size > 0
        ? traces.filter((t) => checkedIds.has(t.id))
        : activeTrace
          ? [activeTrace]
          : [];
    if (chosen.length === 0) return;
    await onGenerateTests(chosen);
    setCheckedIds(new Set());
  };

  if (!activeProjectId) {
    return (
      <div className="space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-white">Trace Explorer</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Ingest JSON conversation traces, validate schema integrity, inspect tool timelines, and synthesize test cases.
          </p>
        </div>
        <div className="surface-panel rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.10] flex items-center justify-center mx-auto">
            <FolderPlus className="w-5 h-5 text-white" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-semibold text-white">Create a project first</h2>
            <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
              Conversation traces are scoped to an evaluation project. Create your first project to start uploading JSON trace datasets.
            </p>
          </div>
          <button
            type="button"
            onClick={onGoToProjects}
            className="btn-luxury inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13px] font-semibold cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Create Project</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Trace Explorer</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Ingest JSON conversation traces, validate schema integrity, inspect tool timelines, and synthesize test cases.
          </p>
          {activeProject && (
            <div className="text-[12px] text-[#7E8696] mt-1.5 flex items-center gap-2">
              <span>Active project</span>
              <span aria-hidden="true">·</span>
              <span className="text-[#D1D5DB] font-medium">{activeProject.name}</span>
              <span aria-hidden="true">·</span>
              <span>{DOMAIN_LABELS[activeProject.domain]}</span>
            </div>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <button
            type="button"
            disabled={!canEdit}
            title={canEdit ? 'Upload JSON traces' : 'View-only access: Editors or the Owner can upload traces'}
            onClick={() => setShowUploadPanel((v) => !v)}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.12] disabled:opacity-40 disabled:cursor-not-allowed text-[13px] font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Upload JSON Traces</span>
          </button>
          <button
            type="button"
            disabled={!canEdit || generatingTests || (checkedIds.size === 0 && !activeTrace)}
            title={canEdit ? 'Generate draft test cases' : 'View-only access: Editors or the Owner can synthesize tests'}
            onClick={handleGenerateSelected}
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>
              {generatingTests
                ? 'Synthesizing...'
                : checkedIds.size > 0
                  ? `Generate Tests (${checkedIds.size})`
                  : 'Generate Test from Active'}
            </span>
          </button>
        </div>
      </div>

      {/* Upload & Validation Panel */}
      {showUploadPanel && (
        <div className="surface-panel rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <FileJson className="w-4 h-4 text-[#C8CFD9]" />
              <h2 className="text-[14.5px] font-semibold text-white">
                JSON Trace Ingestion &amp; Schema Validator
              </h2>
            </div>
            <button
              type="button"
              onClick={() => setShowUploadPanel(false)}
              className="px-2.5 py-1.5 text-[12px] text-[#8E96A5] hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleFileChange}
            className="hidden"
          />

          <div
            onClick={() => fileInputRef.current?.click()}
            className="border border-dashed border-white/[0.16] hover:border-white/35 rounded-xl p-6 text-center bg-[#0B0C0E]/60 cursor-pointer transition-colors"
          >
            <Upload className="w-5 h-5 text-[#9BA3B2] mx-auto mb-2" />
            <div className="text-[13.5px] font-medium text-white">
              Click to choose a JSON conversation trace file
            </div>
            <p className="text-[12px] text-[#7E8696] mt-1">
              Supports array of trace objects or <code className="font-mono">{'{ traces: [...] }'}</code> with role, content, and optional toolCalls. See Help &amp; Docs for schema details.
            </p>
          </div>

          <div className="pt-1 space-y-2">
            <div className="text-[11.5px] font-medium text-[#8E96A5]">
              Sample test datasets (download JSON to upload &amp; test):
            </div>
            <div className="flex flex-wrap gap-2">
              {[
                { file: 'customer_support_traces.json', label: 'Customer Support (15)' },
                { file: 'sales_advisor_traces.json', label: 'Sales Advisor (14)' },
                { file: 'booking_concierge_traces.json', label: 'Booking Concierge (14)' },
                { file: 'adversarial_redteam_traces.json', label: 'Adversarial Red-Team (15)' },
                { file: 'mixed_regression_suite.json', label: 'Mixed Regression (16)' },
              ].map((sample) => (
                <a
                  key={sample.file}
                  href={`/sample-data/${sample.file}`}
                  download={sample.file}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.09] text-[12px] text-[#D1D5DB] hover:text-white transition-colors"
                >
                  <Download className="w-3 h-3 text-[#9BA3B2]" />
                  <span>{sample.label}</span>
                </a>
              ))}
            </div>
          </div>

          {validating && (
            <div className="text-[12.5px] text-[#9BA3B2]">Validating JSON schema...</div>
          )}

          {validationErrors.length > 0 && (
            <div className="rounded-xl bg-red-500/[0.08] border border-red-500/25 p-4 space-y-2">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-red-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Schema validation failed for <span className="font-mono">{uploadFileName}</span> (
                  {validationErrors.length} error{validationErrors.length > 1 ? 's' : ''})
                </span>
              </div>
              <ul className="space-y-1 text-[12px] text-red-200/90 font-mono">
                {validationErrors.map((err, i) => (
                  <li key={i}>
                    [{err.path}] {err.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {integrityReport && validationErrors.length === 0 && integrityReport.status === 'full_duplicate' && (
            <div
              role="alert"
              className="rounded-xl bg-red-500/[0.08] border border-red-500/25 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <ShieldAlert className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="text-[13.5px] font-semibold text-red-300">
                      Data Integrity Conflict: Duplicate traces already exist in{' '}
                      <span className="text-white">{activeProject?.name || 'this project'}</span>
                    </div>
                    <p className="text-[12px] text-red-200/85 leading-relaxed">
                      Import blocked to protect dataset integrity. All{' '}
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {integrityReport.totalUploaded}
                      </span>{' '}
                      trace{integrityReport.totalUploaded === 1 ? '' : 's'} in{' '}
                      <span className="font-mono text-white">{uploadFileName}</span> already match existing conversation elements in this project
                      {integrityReport.sameSourceFileDetected
                        ? ' (same dataset file was previously imported).'
                        : '.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-[12px] font-medium text-white whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Choose Another File
                </button>
              </div>
              <div className="max-h-56 overflow-y-auto divide-y divide-white/[0.06] bg-[#0B0C0E]/75 rounded-lg border border-red-500/20">
                {integrityReport.duplicates.map((dup, idx) => (
                  <div key={`${dup.candidate.id}_${idx}`} className="px-3.5 py-2.5 space-y-0.5 text-[12px]">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-white font-medium truncate">{dup.candidate.title}</span>
                      <span className="text-[11px] font-mono text-red-400 shrink-0">
                        Duplicate · Blocked
                      </span>
                    </div>
                    <div className="text-[11.5px] text-red-200/80">{dup.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {integrityReport && validationErrors.length === 0 && integrityReport.status === 'partial_duplicate' && (
            <div
              role="status"
              className="rounded-xl bg-amber-500/[0.07] border border-amber-500/25 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1 min-w-0">
                    <div className="text-[13.5px] font-semibold text-amber-200">
                      Partial Duplicate Detected in{' '}
                      <span className="font-mono text-white">{uploadFileName}</span>
                    </div>
                    <p className="text-[12px] text-amber-100/85 leading-relaxed font-mono tabular-nums">
                      {integrityReport.uniqueTraces.length} new trace
                      {integrityReport.uniqueTraces.length === 1 ? '' : 's'} ready ·{' '}
                      {integrityReport.duplicates.length} duplicate
                      {integrityReport.duplicates.length === 1 ? '' : 's'} automatically skipped
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="px-4 py-1.5 rounded-lg bg-white text-[#0B0C0E] text-[12.5px] font-semibold hover:bg-neutral-200 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Import {integrityReport.uniqueTraces.length} New Trace
                  {integrityReport.uniqueTraces.length === 1 ? '' : 's'} (Skip{' '}
                  {integrityReport.duplicates.length})
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-white/[0.06] bg-[#0B0C0E]/75 rounded-lg border border-white/[0.08]">
                {integrityReport.uniqueTraces.map((tr) => (
                  <div key={tr.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12px]">
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">{tr.title}</div>
                      <div className="text-[11.5px] text-[#8E96A5] truncate">
                        {tr.messages[0]?.content}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-emerald-400 shrink-0">
                      New · {tr.messages.length} turns
                    </span>
                  </div>
                ))}
                {integrityReport.duplicates.map((dup, idx) => (
                  <div key={`${dup.candidate.id}_dup_${idx}`} className="px-3.5 py-2.5 space-y-0.5 text-[12px] opacity-80">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[#C8CFD9] font-medium truncate">{dup.candidate.title}</span>
                      <span className="text-[11px] font-mono text-amber-400 shrink-0">
                        Duplicate · Skipped
                      </span>
                    </div>
                    <div className="text-[11.5px] text-amber-200/80">{dup.reason}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {integrityReport && validationErrors.length === 0 && integrityReport.status === 'clean' && (
            <div className="rounded-xl bg-emerald-500/[0.06] border border-emerald-500/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[13px] font-semibold text-emerald-400">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    Validated {integrityReport.uniqueTraces.length} conversation trace
                    {integrityReport.uniqueTraces.length > 1 ? 's' : ''} from{' '}
                    <span className="font-mono">{uploadFileName}</span> — Ready to Import
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleConfirmImport}
                  className="px-4 py-1.5 rounded-lg bg-white text-[#0B0C0E] text-[12.5px] font-semibold hover:bg-neutral-200 cursor-pointer"
                >
                  Import {integrityReport.uniqueTraces.length} Trace
                  {integrityReport.uniqueTraces.length > 1 ? 's' : ''}
                </button>
              </div>
              <div className="divide-y divide-white/[0.06] bg-[#0B0C0E]/70 rounded-lg border border-white/[0.07]">
                {integrityReport.uniqueTraces.map((tr) => (
                  <div key={tr.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="min-w-0">
                      <div className="text-white font-medium truncate">{tr.title}</div>
                      <div className="text-[11.5px] text-[#8E96A5] truncate">
                        {tr.messages[0]?.content}
                      </div>
                    </div>
                    <span className="text-[11px] font-mono text-[#9BA3B2] shrink-0">
                      {DOMAIN_LABELS[tr.domain]} · {tr.messages.length} turns
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#14171B] border border-white/[0.06] overflow-x-auto max-w-full">
          {(['all', 'customer_support', 'sales', 'booking', 'adversarial'] as const).map((dom) => {
            const count =
              dom === 'all' ? traces.length : traces.filter((t) => t.domain === dom).length;
            const active = domainFilter === dom;
            return (
              <button
                key={dom}
                type="button"
                onClick={() => setDomainFilter(dom)}
                className={`px-3 py-1.5 rounded-md text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white/[0.1] text-white'
                    : 'text-[#8E96A5] hover:text-white'
                }`}
              >
                {dom === 'all' ? 'All Traces' : DOMAIN_LABELS[dom]}{' '}
                <span className="font-mono text-[11px] text-[#6E7685] ml-1">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-3.5 h-3.5 text-[#737C8C] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter traces or messages..."
            className="w-full rounded-lg bg-[#14171B] border border-white/[0.07] pl-9 pr-3 py-2 text-[12.5px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/25"
          />
        </div>
      </div>

      {/* Main Split: Trace List + Conversation Timeline */}
      {traces.length === 0 ? (
        <div className="surface-panel rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.10] flex items-center justify-center mx-auto">
            <FileJson className="w-5 h-5 text-white" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-semibold text-white">
              {activeProject
                ? `No conversation traces in "${activeProject.name}"`
                : 'No conversation traces uploaded'}
            </h2>
            <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
              Upload a JSON file containing your AI agent&apos;s historical conversation turns to inspect tool calls and synthesize evaluation test cases for this project.
            </p>
          </div>
          <button
            type="button"
            disabled={!canEdit}
            onClick={() => setShowUploadPanel(true)}
            className="btn-luxury inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Upload JSON Traces</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left List */}
          <div className="lg:col-span-5 surface-panel rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between text-[12px] text-[#9BA3B2]">
              <span>Showing {filteredTraces.length} traces</span>
              {checkedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setCheckedIds(new Set())}
                  className="text-white hover:underline cursor-pointer"
                >
                  Clear selected ({checkedIds.size})
                </button>
              )}
            </div>
            <div className="divide-y divide-white/[0.05] max-h-[600px] overflow-y-auto">
              {filteredTraces.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-[#7E8696]">
                  No traces match the current filter.
                </div>
              ) : (
                filteredTraces.map((tr) => {
                  const isSelected = tr.id === activeTrace?.id;
                  const isChecked = checkedIds.has(tr.id);
                  return (
                    <div
                      key={tr.id}
                      onClick={() => setSelectedTraceId(tr.id)}
                      className={`px-4 py-3 flex items-start gap-3 transition-colors cursor-pointer ${
                        isSelected ? 'bg-white/[0.075]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        onChange={(e) => {
                          e.stopPropagation();
                          toggleChecked(tr.id);
                        }}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select trace ${tr.title}`}
                        className="mt-1 rounded border-white/20 bg-[#0B0C0E] accent-white cursor-pointer"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-[13px] font-medium text-white truncate">{tr.title}</div>
                        <p className="text-[12px] text-[#8B93A3] truncate mt-0.5">
                          {tr.messages[0]?.content}
                        </p>
                        <div className="text-[11px] text-[#6E7685] mt-1.5 flex items-center gap-2">
                          <span className={tr.domain === 'adversarial' ? 'text-red-400' : ''}>
                            {DOMAIN_LABELS[tr.domain]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono">{tr.messages.length} turns</span>
                          <span aria-hidden="true">·</span>
                          <span className="truncate font-mono">{tr.sourceFile}</span>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right Timeline Inspector */}
          <div className="lg:col-span-7 surface-panel rounded-xl p-4 sm:p-6">
            {activeTrace ? (
              <div className="space-y-5">
                <div className="border-b border-white/[0.06] pb-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[12px] text-[#8E96A5] flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className={activeTrace.domain === 'adversarial' ? 'text-red-400 font-medium' : ''}>
                        {DOMAIN_LABELS[activeTrace.domain]}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono break-all">{activeTrace.id}</span>
                      {activeTrace.tags.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="break-words">{activeTrace.tags.join(' / ')}</span>
                        </>
                      )}
                    </div>
                    <h2 className="text-[17px] font-semibold text-white mt-1 break-words">
                      {activeTrace.title}
                    </h2>
                  </div>
                  <button
                    type="button"
                    disabled={!canEdit || generatingTests}
                    onClick={() => onGenerateTests([activeTrace])}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.1] disabled:opacity-40 disabled:cursor-not-allowed text-[12.5px] text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Synthesize Test Case</span>
                  </button>
                </div>

                {/* Conversation Timeline */}
                <div className="space-y-4">
                  {activeTrace.messages.map((msg, idx) => (
                    <div key={idx} className="flex items-start gap-3.5">
                      <div className="w-8 h-8 rounded-lg bg-white/[0.05] border border-white/[0.08] flex items-center justify-center shrink-0 mt-0.5">
                        {msg.role === 'user' ? (
                          <User className="w-4 h-4 text-[#D1D5DB]" />
                        ) : (
                          <Bot className="w-4 h-4 text-white" />
                        )}
                      </div>
                      <div className="flex-1 min-w-0 space-y-2">
                        <div className="flex items-center justify-between text-[11.5px] text-[#7E8696]">
                          <span className="font-semibold text-[#C8CFD9] capitalize">{msg.role}</span>
                          <span className="font-mono tabular-nums">
                            {new Date(msg.timestamp).toLocaleTimeString('en-US', {
                              hour: '2-digit',
                              minute: '2-digit',
                              second: '2-digit',
                            })}
                          </span>
                        </div>
                        <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.07] p-3.5 text-[13.5px] text-[#ECEFF4] leading-relaxed">
                          {msg.content}
                        </div>

                        {msg.toolCalls && msg.toolCalls.length > 0 && (
                          <div className="space-y-2 pt-1">
                            {msg.toolCalls.map((tool, tIdx) => (
                              <div
                                key={tIdx}
                                className="rounded-lg bg-white/[0.025] border border-white/[0.06] p-3 text-[12px] font-mono space-y-1"
                              >
                                <div className="flex items-center gap-2 text-[#D1D5DB]">
                                  <Wrench className="w-3.5 h-3.5 text-[#8E96A5]" />
                                  <span className="font-semibold">{tool.name}</span>
                                  <span className="text-[#6E7685]">
                                    ({JSON.stringify(tool.arguments)})
                                  </span>
                                </div>
                                <div className="text-[#9BA3B2] pl-5 break-all">→ {tool.result}</div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-16 text-center text-[13px] text-[#8E96A5]">
                Select a conversation trace on the left to inspect its full timeline.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
