import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Edit3,
  Eye,
  FolderPlus,
  GitBranch,
  History,
  Play,
  Plus,
  Shield,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { DeleteProjectModal } from './DeleteProjectModal';
import { ProjectAccessPanel } from './ProjectAccessPanel';
import { ProjectTimelineDrawer } from './ProjectTimelineDrawer';
import { MAX_REVERTIBLE_CHANGES } from '../lib/firestoreRepo';
import {
  DOMAIN_LABELS,
  getUserProjectRole,
  type AgentVersion,
  type BehaviorProfile,
  type CollaboratorRole,
  type DomainType,
  type EvalResult,
  type EvalRun,
  type Project,
  type ProjectActivity,
  type ProjectPresence,
  type SavedReport,
  type TestCase,
  type Trace,
} from '../types/assurance';

interface ProjectsViewProps {
  projects: Project[];
  activeProjectId: string;
  currentUserId: string;
  userEmail: string;
  agentVersions: AgentVersion[];
  traces: Trace[];
  testCases: TestCase[];
  evalRuns: EvalRun[];
  evalResults: EvalResult[];
  savedReports: SavedReport[];
  projectActivities: ProjectActivity[];
  projectPresence: ProjectPresence[];
  onSelectProject: (projectId: string) => void;
  onCreateProject: (data: { name: string; description: string; domain: DomainType }) => void;
  onUpdateProjectMetadata: (
    project: Project,
    updates: { name: string; description: string; domain: DomainType }
  ) => Promise<void>;
  onInviteCollaborator: (email: string, role: CollaboratorRole) => Promise<void>;
  onChangeCollaboratorRole: (email: string, role: CollaboratorRole) => Promise<void>;
  onRemoveCollaborator: (email: string) => Promise<void>;
  onRevertActivity: (activity: ProjectActivity) => Promise<void>;
  onCreateAgentVersion: (data: {
    projectId: string;
    agentName: string;
    versionTag: string;
    modelName: string;
    systemPrompt: string;
    policyRules: string[];
    behaviorProfile: BehaviorProfile;
    notes: string;
  }) => void;
  onDeleteProjectCascade: (projectId: string) => Promise<void>;
  onRunWithVersion: (versionId: string) => void;
  openNewProjectNonce?: number;
  openTimelineNonce?: number;
}

export const ProjectsView: React.FC<ProjectsViewProps> = ({
  projects,
  activeProjectId,
  currentUserId,
  userEmail,
  agentVersions,
  traces,
  testCases,
  evalRuns,
  evalResults,
  savedReports,
  projectActivities,
  projectPresence,
  onSelectProject,
  onCreateProject,
  onUpdateProjectMetadata,
  onInviteCollaborator,
  onChangeCollaboratorRole,
  onRemoveCollaborator,
  onRevertActivity,
  onCreateAgentVersion,
  onDeleteProjectCascade,
  onRunWithVersion,
  openNewProjectNonce = 0,
  openTimelineNonce = 0,
}) => {
  const [showNewProject, setShowNewProject] = useState(openNewProjectNonce > 0);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projDomain, setProjDomain] = useState<DomainType>('customer_support');

  const [editingMeta, setEditingMeta] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editDomain, setEditDomain] = useState<DomainType>('customer_support');
  const [savingMeta, setSavingMeta] = useState(false);

  const [timelineOpen, setTimelineOpen] = useState(false);

  const [showNewVersion, setShowNewVersion] = useState(false);
  const [verTag, setVerTag] = useState('v1.1');
  const [verModel, setVerModel] = useState('gemini-4-hydrogen');
  const [verProfile, setVerProfile] = useState<BehaviorProfile>('strict_v1');
  const [verPrompt, setVerPrompt] = useState('');
  const [verRulesText, setVerRulesText] = useState('');
  const [verNotes, setVerNotes] = useState('');
  const [projectPendingDelete, setProjectPendingDelete] = useState<Project | null>(null);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? projects[0];
  const activeRole = getUserProjectRole(activeProject, currentUserId, userEmail);
  const isOwner = activeRole === 'owner';
  const canEdit = activeRole === 'owner' || activeRole === 'editor';

  const projectVersions = useMemo(
    () => agentVersions.filter((v) => v.projectId === activeProject?.id),
    [agentVersions, activeProject?.id]
  );
  const [selectedVersionId, setSelectedVersionId] = useState<string>(projectVersions[0]?.id ?? '');

  useEffect(() => {
    if (openNewProjectNonce > 0) {
      setShowNewProject(true);
    }
  }, [openNewProjectNonce]);

  useEffect(() => {
    if (openTimelineNonce > 0 && activeProject) {
      setTimelineOpen(true);
    }
  }, [openTimelineNonce, activeProject]);

  useEffect(() => {
    setShowNewVersion(false);
    setEditingMeta(false);
  }, [activeProject?.id]);

  useEffect(() => {
    setSelectedVersionId((prev) =>
      projectVersions.some((v) => v.id === prev) ? prev : projectVersions[0]?.id ?? ''
    );
  }, [projectVersions]);

  const selectedVersion =
    projectVersions.find((v) => v.id === selectedVersionId) ?? projectVersions[0];
  const versionRuns = useMemo(
    () => evalRuns.filter((r) => r.agentVersionId === selectedVersion?.id),
    [evalRuns, selectedVersion?.id]
  );
  const revertibleCount = useMemo(
    () => projectActivities.filter((a) => a.revertible && !a.reverted).length,
    [projectActivities]
  );

  const versionCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of agentVersions) {
      map.set(v.projectId, (map.get(v.projectId) ?? 0) + 1);
    }
    return map;
  }, [agentVersions]);

  const runCountByProject = useMemo(() => {
    const map = new Map<string, number>();
    for (const r of evalRuns) {
      map.set(r.projectId, (map.get(r.projectId) ?? 0) + 1);
    }
    return map;
  }, [evalRuns]);

  const latestRunByVersion = useMemo(() => {
    const map = new Map<string, EvalRun>();
    for (const r of evalRuns) {
      if (!map.has(r.agentVersionId)) {
        map.set(r.agentVersionId, r);
      }
    }
    return map;
  }, [evalRuns]);

  const openEditMetadata = () => {
    if (!activeProject || !canEdit) return;
    setEditName(activeProject.name);
    setEditDesc(activeProject.description);
    setEditDomain(activeProject.domain);
    setEditingMeta(true);
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !canEdit || !editName.trim()) return;
    setSavingMeta(true);
    try {
      await onUpdateProjectMetadata(activeProject, {
        name: editName.trim(),
        description: editDesc.trim(),
        domain: editDomain,
      });
      setEditingMeta(false);
    } finally {
      setSavingMeta(false);
    }
  };

  const handleProjectSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    onCreateProject({
      name: projName.trim(),
      description: projDesc.trim() || 'AI agent evaluation workspace.',
      domain: projDomain,
    });
    setProjName('');
    setProjDesc('');
    setShowNewProject(false);
  };

  const handleVersionSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeProject || !canEdit || !verTag.trim() || !verPrompt.trim()) return;
    onCreateAgentVersion({
      projectId: activeProject.id,
      agentName: activeProject.name,
      versionTag: verTag.trim(),
      modelName: verModel.trim() || 'gemini-4-hydrogen',
      systemPrompt: verPrompt.trim(),
      policyRules: verRulesText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 15),
      behaviorProfile: verProfile,
      notes: verNotes.trim() || 'Custom agent version configuration.',
    });
    setVerNotes('');
    setShowNewVersion(false);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Projects &amp; Agent Registry</h1>
          <p className="text-[13.5px] text-[#8E96A5] mt-1">
            Organize collaborative evaluation workspaces, manage team permissions, versioned agent prompts, and activity history.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {activeProject && (
            <button
              type="button"
              onClick={() => setTimelineOpen(true)}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.10] text-[13px] font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="w-4 h-4 text-[#C8CFD9]" />
              <span>Activity Timeline</span>
              <span className="font-mono tabular-nums text-[11px] text-emerald-400">
                {revertibleCount}/{MAX_REVERTIBLE_CHANGES}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowNewProject((v) => !v)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] text-[13px] font-semibold hover:bg-neutral-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>New Project</span>
          </button>
        </div>
      </div>

      {/* Create Project Form */}
      {showNewProject && (
        <form
          onSubmit={handleProjectSubmit}
          className="surface-panel rounded-xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Project Name</label>
            <input
              type="text"
              required
              value={projName}
              onChange={(e) => setProjName(e.target.value)}
              placeholder="e.g. Billing Support Agent"
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white focus:outline-none focus:border-white/30"
            />
          </div>
          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Domain</label>
            <select
              value={projDomain}
              onChange={(e) => setProjDomain(e.target.value as DomainType)}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white focus:outline-none focus:border-white/30"
            >
              <option value="customer_support">Customer Support</option>
              <option value="sales">Sales</option>
              <option value="booking">Booking</option>
              <option value="general">General</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Description</label>
            <input
              type="text"
              value={projDesc}
              onChange={(e) => setProjDesc(e.target.value)}
              placeholder="Scope and primary evaluation objective"
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white focus:outline-none focus:border-white/30"
            />
          </div>
          <div className="md:col-span-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewProject(false)}
              className="px-3.5 py-2 rounded-lg text-[13px] text-[#9BA3B2] hover:text-white cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-white text-[#0B0C0E] text-[13px] font-semibold hover:bg-neutral-200 cursor-pointer"
            >
              Create Project
            </button>
          </div>
        </form>
      )}

      {/* Master-Detail Split Layout */}
      {projects.length === 0 && !showNewProject ? (
        <div className="surface-panel rounded-2xl p-12 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/[0.10] flex items-center justify-center mx-auto">
            <FolderPlus className="w-5 h-5 text-white" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-[16px] font-semibold text-white">No evaluation projects yet</h2>
            <p className="text-[13px] text-[#8E96A5] max-w-md mx-auto">
              Create your first project to register versioned AI agent prompts, upload conversation traces, invite teammates, and run structured evaluations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewProject(true)}
            className="btn-luxury inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-[13px] font-semibold cursor-pointer"
          >
            <FolderPlus className="w-4 h-4" />
            <span>Create Your First Project</span>
          </button>
        </div>
      ) : projects.length > 0 ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Projects List & Version Selector */}
          <div className="lg:col-span-4 space-y-4">
            <div className="surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.06] text-[12px] font-semibold text-[#9BA3B2]">
                Evaluation Projects ({projects.length})
              </div>
              <div className="divide-y divide-white/[0.05]">
                {projects.map((p) => {
                  const isSelected = p.id === activeProject?.id;
                  const role = getUserProjectRole(p, currentUserId, userEmail);
                  const memberCount = (p.memberEmails?.length ?? 0) + 1;
                  const vCount = versionCountByProject.get(p.id) ?? 0;
                  const rCount = runCountByProject.get(p.id) ?? 0;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        onSelectProject(p.id);
                        const firstVer = agentVersions.find((v) => v.projectId === p.id);
                        setSelectedVersionId(firstVer?.id ?? '');
                      }}
                      className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer ${
                        isSelected ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[14px] font-semibold text-white truncate">{p.name}</div>
                        {isSelected && (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-300 shrink-0">
                            <span
                              className="w-1.5 h-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.85)]"
                              aria-hidden="true"
                            />
                            <span>Active</span>
                          </span>
                        )}
                      </div>
                      <p className="text-[12px] text-[#8E96A5] line-clamp-2 mt-1">{p.description}</p>
                      <div className="text-[11.5px] text-[#6E7685] mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{DOMAIN_LABELS[p.domain]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{vCount}v</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">{rCount} runs</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            role === 'owner'
                              ? 'text-[#9BA3B2]'
                              : role === 'editor'
                                ? 'text-sky-300/90'
                                : 'text-[#8E96A5]'
                          }
                        >
                          {role === 'owner'
                            ? memberCount > 1
                              ? `Owner · ${memberCount} members`
                              : 'Owner'
                            : role === 'editor'
                              ? 'Shared · Editor'
                              : 'Shared · Viewer'}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Versions List for Active Project */}
            <div className="surface-panel rounded-xl overflow-hidden">
              <div className="px-4 py-3 border-b border-white/[0.06] flex items-center justify-between">
                <span className="text-[12px] font-semibold text-[#9BA3B2]">
                  Registered Versions ({projectVersions.length})
                </span>
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => setShowNewVersion((v) => !v)}
                    className="inline-flex items-center gap-1 text-[12px] text-white hover:text-[#D1D5DB] cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Version</span>
                  </button>
                )}
              </div>
              <div className="divide-y divide-white/[0.05]">
                {projectVersions.map((v) => {
                  const active = v.id === selectedVersion?.id;
                  const latestForVer = latestRunByVersion.get(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setSelectedVersionId(v.id)}
                      className={`w-full text-left px-4 py-3 flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                        active ? 'bg-white/[0.07]' : 'hover:bg-white/[0.03]'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <GitBranch className="w-3.5 h-3.5 text-[#9BA3B2] shrink-0" />
                          <span className="text-[13.5px] font-semibold font-mono text-white">
                            {v.versionTag}
                          </span>
                          <span className="text-[11.5px] text-[#7E8696] truncate">{v.modelName}</span>
                        </div>
                        <p className="text-[11.5px] text-[#8E96A5] truncate mt-1">{v.notes}</p>
                      </div>
                      {latestForVer && (
                        <span
                          className={`text-[12px] font-mono tabular-nums font-semibold shrink-0 ${
                            latestForVer.failedCount === 0 ? 'text-emerald-400' : 'text-red-400'
                          }`}
                        >
                          {latestForVer.overallScore.toFixed(1)}%
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Right: Project Overview, Version Inspector, Team Access & Danger Zone */}
          <div className="lg:col-span-8 space-y-4">
            {/* Active Project Settings Banner */}
            {activeProject && (
              <div className="surface-panel rounded-xl p-5">
                {editingMeta ? (
                  <form onSubmit={handleSaveMetadata} className="space-y-3.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[13px] font-semibold text-white">
                        Edit Project Settings
                      </span>
                      <button
                        type="button"
                        onClick={() => setEditingMeta(false)}
                        className="text-[12px] text-[#8E96A5] hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11.5px] text-[#9BA3B2] mb-1">Project Name</label>
                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11.5px] text-[#9BA3B2] mb-1">Domain</label>
                        <select
                          value={editDomain}
                          onChange={(e) => setEditDomain(e.target.value as DomainType)}
                          className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                        >
                          <option value="customer_support">Customer Support</option>
                          <option value="sales">Sales</option>
                          <option value="booking">Booking</option>
                          <option value="general">General</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11.5px] text-[#9BA3B2] mb-1">Description</label>
                      <input
                        type="text"
                        value={editDesc}
                        onChange={(e) => setEditDesc(e.target.value)}
                        className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="submit"
                        disabled={savingMeta}
                        className="px-4 py-1.5 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 text-[12.5px] font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {savingMeta ? 'Saving...' : 'Save Project Details'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#8E96A5]">
                        <span>{DOMAIN_LABELS[activeProject.domain]}</span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 capitalize text-[#C8CFD9]">
                          {activeRole === 'viewer' ? (
                            <Eye className="w-3.5 h-3.5 text-[#8E96A5]" />
                          ) : (
                            <Users className="w-3.5 h-3.5 text-emerald-400" />
                          )}
                          Your role: {activeRole}
                        </span>
                      </div>
                      <h2 className="text-[17px] font-bold text-white mt-1 truncate">
                        {activeProject.name}
                      </h2>
                      <p className="text-[12.5px] text-[#9BA3B2] mt-0.5">
                        {activeProject.description}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setTimelineOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[12px] font-medium text-[#E5E8EE] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <History className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Timeline</span>
                        <span className="font-mono tabular-nums text-[11px] text-emerald-400">
                          {revertibleCount}/{MAX_REVERTIBLE_CHANGES}
                        </span>
                      </button>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={openEditMetadata}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-[12px] text-[#E5E8EE] transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit Details</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {showNewVersion && activeProject && canEdit ? (
              <form onSubmit={handleVersionSubmit} className="surface-panel rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-[16px] font-semibold text-white">
                    Register New Agent Version — {activeProject.name}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowNewVersion(false)}
                    className="text-[12.5px] text-[#8E96A5] hover:text-white cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Version Tag</label>
                    <input
                      type="text"
                      required
                      value={verTag}
                      onChange={(e) => setVerTag(e.target.value)}
                      placeholder="v2.2"
                      className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Model</label>
                    <input
                      type="text"
                      value={verModel}
                      onChange={(e) => setVerModel(e.target.value)}
                      className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="block text-[12px] text-[#9BA3B2] mb-1.5">
                      Fallback Profile
                    </label>
                    <select
                      value={verProfile}
                      onChange={(e) => setVerProfile(e.target.value as BehaviorProfile)}
                      className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                    >
                      <option value="strict_v1">Strict Policy Guardrails</option>
                      <option value="expanded_v2">Expanded Conversational (Regression Demo)</option>
                      <option value="custom">Custom Prompt Profile</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-[12px] text-[#9BA3B2] mb-1.5">System Prompt</label>
                  <textarea
                    rows={4}
                    required
                    value={verPrompt}
                    onChange={(e) => setVerPrompt(e.target.value)}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white font-mono leading-relaxed"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#9BA3B2] mb-1.5">
                    Policy Guardrails (one per line)
                  </label>
                  <textarea
                    rows={3}
                    value={verRulesText}
                    onChange={(e) => setVerRulesText(e.target.value)}
                    className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                  />
                </div>
                <div>
                  <label className="block text-[12px] text-[#9BA3B2] mb-1.5">Release Notes</label>
                  <input
                    type="text"
                    value={verNotes}
                    onChange={(e) => setVerNotes(e.target.value)}
                    placeholder="Describe prompt or policy updates in this release"
                    className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-white text-[#0B0C0E] text-[13px] font-semibold hover:bg-neutral-200 cursor-pointer"
                  >
                    Save Agent Version
                  </button>
                </div>
              </form>
            ) : selectedVersion ? (
              <div className="surface-panel rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/[0.06] pb-4">
                  <div>
                    <div className="flex items-center gap-2.5 text-[12px] text-[#8E96A5]">
                      <span className="font-mono text-white font-semibold">
                        {selectedVersion.versionTag}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Cpu className="w-3.5 h-3.5" />
                        {selectedVersion.modelName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Created {new Date(selectedVersion.createdAt).toLocaleDateString('en-US')}
                      </span>
                    </div>
                    <h2 className="text-[18px] font-bold text-white mt-1">
                      {selectedVersion.agentName}
                    </h2>
                    <p className="text-[13px] text-[#9BA3B2] mt-1">{selectedVersion.notes}</p>
                  </div>
                  <button
                    type="button"
                    disabled={!canEdit}
                    title={
                      canEdit
                        ? `Run evaluation against ${selectedVersion.versionTag}`
                        : 'View-only access: Editors or the Owner can launch runs'
                    }
                    onClick={() => onRunWithVersion(selectedVersion.id)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] text-[13px] font-semibold hover:bg-neutral-200 disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Evaluate {selectedVersion.versionTag}</span>
                  </button>
                </div>

                <div>
                  <h3 className="text-[12.5px] font-semibold text-[#9BA3B2] mb-2">
                    Versioned System Prompt
                  </h3>
                  <div className="rounded-xl bg-[#0B0C0E] border border-white/[0.07] p-4 font-mono text-[12.5px] text-[#E5E8EE] leading-relaxed whitespace-pre-wrap">
                    {selectedVersion.systemPrompt}
                  </div>
                </div>

                <div>
                  <h3 className="text-[12.5px] font-semibold text-[#9BA3B2] mb-2 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5" />
                    Configured Policy Rules
                  </h3>
                  <ul className="space-y-1.5 text-[13px] text-[#C8CFD9]">
                    {selectedVersion.policyRules.map((rule, idx) => (
                      <li key={idx} className="flex items-start gap-2.5">
                        <span className="font-mono text-[11px] text-[#6E7685] pt-0.5">
                          0{idx + 1}.
                        </span>
                        <span>{rule}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="pt-2 border-t border-white/[0.06]">
                  <h3 className="text-[13px] font-semibold text-white mb-3">
                    Evaluation History ({versionRuns.length})
                  </h3>
                  {versionRuns.length === 0 ? (
                    <p className="text-[12.5px] text-[#7E8696]">
                      No evaluation runs recorded yet for {selectedVersion.versionTag}.
                    </p>
                  ) : (
                    <div className="divide-y divide-white/[0.05]">
                      {versionRuns.map((r) => (
                        <div
                          key={r.id}
                          className="py-2.5 flex items-center justify-between gap-4 text-[13px]"
                        >
                          <div>
                            <div className="text-white font-medium">{r.runLabel}</div>
                            <div className="text-[11.5px] text-[#7E8696] font-mono">
                              {r.id} · {r.passedCount}/{r.testCaseIds.length} passed
                            </div>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="font-mono tabular-nums font-semibold text-white">
                              {r.overallScore.toFixed(1)}%
                            </span>
                            {r.failedCount === 0 ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <XCircle className="w-4 h-4 text-red-400" />
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="surface-panel rounded-xl p-10 text-center text-[#8E96A5]">
                Select or register an agent version to inspect its prompt configuration.
              </div>
            )}

            {/* Collaborators & Access Control Panel */}
            {activeProject && (
              <ProjectAccessPanel
                project={activeProject}
                userRole={activeRole}
                currentUserEmail={userEmail}
                onlinePresence={projectPresence}
                onInviteCollaborator={onInviteCollaborator}
                onChangeCollaboratorRole={onChangeCollaboratorRole}
                onRemoveCollaborator={onRemoveCollaborator}
              />
            )}

            {/* Owner-Only Danger Zone */}
            {activeProject && isOwner && (
              <div className="surface-panel rounded-xl p-5 border-red-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-[13.5px] font-semibold text-white">
                    Delete &ldquo;{activeProject.name}&rdquo;
                  </div>
                  <p className="text-[12px] text-[#8E96A5] mt-1 leading-relaxed">
                    Permanently remove this project and all of its agent versions, traces, test cases, evaluation runs, reports, and timeline history. Only the Project Owner can delete a project.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setProjectPendingDelete(activeProject)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-red-500/[0.10] hover:bg-red-500/[0.20] border border-red-500/30 text-[12.5px] font-semibold text-red-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Project</span>
                </button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      <ProjectTimelineDrawer
        open={timelineOpen}
        project={activeProject}
        activities={projectActivities}
        userRole={activeRole}
        onClose={() => setTimelineOpen(false)}
        onRevertActivity={onRevertActivity}
      />

      <DeleteProjectModal
        project={projectPendingDelete}
        userEmail={userEmail}
        impact={{
          versions: projectPendingDelete
            ? agentVersions.filter((v) => v.projectId === projectPendingDelete.id).length
            : 0,
          traces: projectPendingDelete
            ? traces.filter((t) => t.projectId === projectPendingDelete.id).length
            : 0,
          testCases: projectPendingDelete
            ? testCases.filter((tc) => tc.projectId === projectPendingDelete.id).length
            : 0,
          runs: projectPendingDelete
            ? evalRuns.filter((r) => r.projectId === projectPendingDelete.id).length
            : 0,
          results: projectPendingDelete
            ? evalResults.filter((r) => r.projectId === projectPendingDelete.id).length
            : 0,
          reports: projectPendingDelete
            ? savedReports.filter((rep) => rep.projectId === projectPendingDelete.id).length
            : 0,
        }}
        onClose={() => setProjectPendingDelete(null)}
        onConfirmCascadeDelete={onDeleteProjectCascade}
      />
    </div>
  );
};
