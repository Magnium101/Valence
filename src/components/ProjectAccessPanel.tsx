import React, { useState } from 'react';
import {
  Crown,
  Loader2,
  Mail,
  Shield,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import { MAX_PROJECT_MEMBERS } from '../lib/firestoreRepo';
import type {
  CollaboratorRole,
  Project,
  ProjectPresence,
  ProjectRole,
} from '../types/assurance';

interface ProjectAccessPanelProps {
  project: Project;
  userRole: ProjectRole | null;
  currentUserEmail: string;
  onlinePresence: ProjectPresence[];
  onInviteCollaborator: (email: string, role: CollaboratorRole) => Promise<void>;
  onChangeCollaboratorRole: (email: string, role: CollaboratorRole) => Promise<void>;
  onRemoveCollaborator: (email: string) => Promise<void>;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const ProjectAccessPanel: React.FC<ProjectAccessPanelProps> = ({
  project,
  userRole,
  currentUserEmail,
  onlinePresence,
  onInviteCollaborator,
  onChangeCollaboratorRole,
  onRemoveCollaborator,
}) => {
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<CollaboratorRole>('editor');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const isOwner = userRole === 'owner';
  const memberEmails = project.memberEmails ?? [];
  const memberRoles = project.memberRoles ?? {};
  const ownerEmail = (project.ownerEmail || (isOwner ? currentUserEmail : '')).trim().toLowerCase();
  const onlineEmails = new Set(onlinePresence.map((p) => p.email.trim().toLowerCase()));

  const handleInviteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const cleaned = inviteEmail.trim().toLowerCase();
    if (!EMAIL_REGEX.test(cleaned)) {
      setErrorMsg('Enter a valid collaborator email address.');
      return;
    }
    if (cleaned === ownerEmail) {
      setErrorMsg('The project owner already has full access.');
      return;
    }
    if (memberEmails.includes(cleaned)) {
      setErrorMsg('This email already has access to the project.');
      return;
    }
    if (memberEmails.length >= MAX_PROJECT_MEMBERS) {
      setErrorMsg(`A project can have up to ${MAX_PROJECT_MEMBERS} collaborators.`);
      return;
    }

    setBusyAction('invite');
    try {
      await onInviteCollaborator(cleaned, inviteRole);
      setInviteEmail('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add collaborator.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRoleChange = async (email: string, nextRole: CollaboratorRole) => {
    setErrorMsg(null);
    setBusyAction(`role:${email}`);
    try {
      await onChangeCollaboratorRole(email, nextRole);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update role.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemove = async (email: string) => {
    setErrorMsg(null);
    setBusyAction(`remove:${email}`);
    try {
      await onRemoveCollaborator(email);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove collaborator.');
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="surface-panel rounded-xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#C8CFD9]" />
            <h3 className="text-[14px] font-semibold text-white">
              Collaborators &amp; Access Control
            </h3>
          </div>
          <p className="text-[12px] text-[#8E96A5] mt-1">
            {isOwner
              ? 'Grant real-time Editor or Viewer access by email. Changes sync instantly to all collaborators.'
              : 'Access is managed by the Project Owner. All listed members receive real-time updates.'}
          </p>
        </div>
        <span className="text-[11.5px] font-mono tabular-nums text-[#7E8696]">
          {memberEmails.length + 1} member{memberEmails.length === 0 ? '' : 's'}
        </span>
      </div>

      {/* Owner-Only Email Invite Form */}
      {isOwner && (
        <form onSubmit={handleInviteSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1 min-w-0">
            <Mail className="w-3.5 h-3.5 text-[#737C8C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="email"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              placeholder="teammate@company.com"
              disabled={busyAction !== null}
              className="w-full rounded-lg bg-[#0B0C0E] border border-white/10 pl-9 pr-3 py-2 text-[13px] text-white placeholder-[#6E7685] focus:outline-none focus:border-white/30"
            />
          </div>
          <select
            value={inviteRole}
            onChange={(e) => setInviteRole(e.target.value as CollaboratorRole)}
            disabled={busyAction !== null}
            aria-label="Collaborator role"
            className="rounded-lg bg-[#0B0C0E] border border-white/10 px-3 py-2 text-[13px] text-white focus:outline-none focus:border-white/30"
          >
            <option value="editor">Editor (Edit &amp; Revert)</option>
            <option value="viewer">Viewer (Read-Only)</option>
          </select>
          <button
            type="submit"
            disabled={busyAction !== null || !inviteEmail.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-white text-[#0B0C0E] hover:bg-neutral-200 disabled:opacity-45 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {busyAction === 'invite' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <UserPlus className="w-3.5 h-3.5" />
            )}
            <span>Add Member</span>
          </button>
        </form>
      )}

      {errorMsg && (
        <div className="rounded-lg bg-red-500/[0.08] border border-red-500/25 px-3 py-2 text-[12px] text-red-200">
          {errorMsg}
        </div>
      )}

      {/* Roster List */}
      <div className="divide-y divide-white/[0.05] rounded-lg border border-white/[0.06] bg-[#0D0F13]/70">
        {/* Project Owner Row */}
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-3">
          <div className="min-w-0 flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-full bg-white/[0.12] flex items-center justify-center shrink-0">
              <Crown className="w-3.5 h-3.5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[13px] font-medium text-white truncate">
                <span className="truncate">{project.ownerName || 'Project Owner'}</span>
                {onlineEmails.has(ownerEmail) && (
                  <span
                    className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                    title="Online in this project"
                  />
                )}
              </div>
              {ownerEmail && (
                <div className="text-[11.5px] font-mono text-[#7E8696] truncate">{ownerEmail}</div>
              )}
            </div>
          </div>
          <span className="text-[11.5px] font-medium text-amber-300/90 shrink-0">Owner</span>
        </div>

        {/* Invited Collaborators */}
        {memberEmails.length === 0 ? (
          <div className="px-3.5 py-3 text-[12px] text-[#7E8696]">
            No collaborators invited yet.{' '}
            {isOwner
              ? 'Add teammate emails above to co-edit test cases, runs, and reports in real time.'
              : ''}
          </div>
        ) : (
          memberEmails.map((email) => {
            const role: CollaboratorRole = memberRoles[email] === 'editor' ? 'editor' : 'viewer';
            const isOnline = onlineEmails.has(email);
            const isSelf = email === currentUserEmail.trim().toLowerCase();
            const isRowBusy = busyAction === `role:${email}` || busyAction === `remove:${email}`;

            return (
              <div
                key={email}
                className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="min-w-0 flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-full bg-white/[0.07] text-[11px] font-semibold text-[#D1D5DB] flex items-center justify-center shrink-0">
                    {email.slice(0, 2).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-[12.5px] font-mono text-white truncate">
                      <span className="truncate">{email}</span>
                      {isSelf && (
                        <span className="text-[11px] font-sans text-[#7E8696]">(you)</span>
                      )}
                      {isOnline && (
                        <span
                          className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"
                          title="Online in this project"
                        />
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isOwner ? (
                    <>
                      <select
                        value={role}
                        disabled={isRowBusy || busyAction !== null}
                        onChange={(e) => handleRoleChange(email, e.target.value as CollaboratorRole)}
                        aria-label={`Role for ${email}`}
                        className="rounded-md bg-[#121418] border border-white/10 px-2.5 py-1 text-[12px] text-[#E5E8EE] focus:outline-none focus:border-white/30"
                      >
                        <option value="editor">Editor</option>
                        <option value="viewer">Viewer</option>
                      </select>
                      <button
                        type="button"
                        disabled={isRowBusy || busyAction !== null}
                        onClick={() => handleRemove(email)}
                        title={`Remove ${email}`}
                        aria-label={`Remove ${email}`}
                        className="p-1.5 rounded-md text-[#7E8696] hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer disabled:opacity-40"
                      >
                        {busyAction === `remove:${email}` ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <UserMinus className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11.5px] text-[#9BA3B2] capitalize">
                      <Shield className="w-3 h-3 text-[#7E8696]" />
                      {role}
                    </span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
