'use client';

import { useId, useState, type FormEvent } from 'react';
import { ApiError, projectsApi } from '@/lib/api';
import { ROLE_META } from '@/lib/permissions';
import type { ProjectMember, ProjectRole } from '@/lib/types';
import { ConfirmDialog } from './confirm-dialog';
import { Avatar } from './task-bits';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

interface ProjectMembersPanelProps {
  projectId: string;
  members: ProjectMember[];
  currentUserId?: string;
  canAddMember: boolean;
  canUpdateRole: boolean;
  canRemoveMember: boolean;
  onMemberAdded: (member: ProjectMember) => void;
  onMemberUpdated: (member: ProjectMember) => void;
  onMemberRemoved: (memberId: string) => void;
}

type AssignableRole = Exclude<ProjectRole, 'OWNER'>;

const ASSIGNABLE_ROLES: readonly AssignableRole[] = ['ADMIN', 'MEMBER', 'VIEWER'];
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function ProjectMembersPanel({
  projectId,
  members,
  currentUserId,
  canAddMember,
  canUpdateRole,
  canRemoveMember,
  onMemberAdded,
  onMemberUpdated,
  onMemberRemoved,
}: ProjectMembersPanelProps) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<AssignableRole>('MEMBER');
  const [emailDirty, setEmailDirty] = useState(false);
  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteSuccess, setInviteSuccess] = useState<string | null>(null);
  const [isInviting, setIsInviting] = useState(false);

  const [updatingMemberId, setUpdatingMemberId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [memberToRemove, setMemberToRemove] = useState<ProjectMember | null>(
    null,
  );

  const emailId = useId();
  const emailErrorId = useId();
  const roleId = useId();

  const validateEmail = (value: string): string | undefined => {
    const trimmed = value.trim();
    if (!trimmed) {
      return 'Enter the teammate’s email address.';
    }
    if (!EMAIL_REGEX.test(trimmed)) {
      return 'Enter an email address in the format you@example.com.';
    }
    return undefined;
  };

  const handleInviteSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setInviteError(null);
    setInviteSuccess(null);

    const nextError = validateEmail(email);
    if (nextError) {
      setEmailDirty(true);
      setEmailError(nextError);
      return;
    }

    setIsInviting(true);
    try {
      const created = await projectsApi.addMember(projectId, {
        email: email.trim().toLowerCase(),
        role,
      });
      onMemberAdded(created);
      setEmail('');
      setRole('MEMBER');
      setEmailDirty(false);
      setEmailError(undefined);
      setInviteSuccess(`Added ${created.user.name} as ${ROLE_META[created.role].label}.`);
    } catch (err) {
      setInviteError(
        err instanceof ApiError
          ? err.message
          : 'Failed to add member. Please try again.',
      );
    } finally {
      setIsInviting(false);
    }
  };

  const handleRoleChange = async (
    member: ProjectMember,
    nextRole: AssignableRole,
  ) => {
    setActionError(null);
    setUpdatingMemberId(member.id);
    try {
      const updated = await projectsApi.updateMemberRole(projectId, member.id, {
        role: nextRole,
      });
      onMemberUpdated(updated);
    } catch (err) {
      setActionError(
        err instanceof ApiError
          ? err.message
          : 'Failed to update member role.',
      );
    } finally {
      setUpdatingMemberId(null);
    }
  };

  const handleConfirmRemove = async () => {
    if (!memberToRemove) {
      return;
    }
    await projectsApi.removeMember(projectId, memberToRemove.id);
    onMemberRemoved(memberToRemove.id);
  };

  return (
    <div className="space-y-6">
      {canAddMember ? (
        <section
          aria-label="Invite team member"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
            Add team member
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Invite an existing registered user by their account email address.
          </p>

          {inviteError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
            >
              <ErrorIcon />
              <span>{inviteError}</span>
            </div>
          ) : null}

          {inviteSuccess ? (
            <div
              role="status"
              className="mt-4 rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-sm text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-950/60 dark:text-emerald-200"
            >
              {inviteSuccess}
            </div>
          ) : null}

          <form
            method="POST"
            onSubmit={handleInviteSubmit}
            noValidate
            className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start"
          >
            <div className="flex flex-1 flex-col gap-1.5">
              <label
                htmlFor={emailId}
                className="text-xs font-medium text-slate-800 dark:text-zinc-200"
              >
                Email address <span aria-hidden="true">*</span>
              </label>
              <input
                id={emailId}
                name="email"
                type="email"
                required
                spellCheck={false}
                autoComplete="off"
                placeholder="teammate@example.com"
                value={email}
                onChange={(e) => {
                  const val = e.target.value;
                  setEmail(val);
                  setEmailDirty(true);
                  setInviteError(null);
                  setInviteSuccess(null);
                  if (emailError) {
                    setEmailError(validateEmail(val));
                  }
                }}
                onBlur={() => {
                  if (emailDirty) {
                    setEmailError(validateEmail(email));
                  }
                }}
                aria-invalid={emailError ? 'true' : 'false'}
                aria-describedby={emailError ? emailErrorId : undefined}
                className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-[invalid=true]:border-red-600 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50"
              />
              {emailError ? (
                <div
                  id={emailErrorId}
                  className="flex items-start gap-1.5 text-xs text-red-700 dark:text-red-300"
                >
                  <ErrorIcon />
                  <span>{emailError}</span>
                </div>
              ) : null}
            </div>

            <div className="flex flex-col gap-1.5 sm:w-40">
              <label
                htmlFor={roleId}
                className="text-xs font-medium text-slate-800 dark:text-zinc-200"
              >
                Role
              </label>
              <select
                id={roleId}
                name="role"
                value={role}
                onChange={(e) => setRole(e.target.value as AssignableRole)}
                className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm pointer-coarse:text-base text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50"
              >
                {ASSIGNABLE_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_META[r].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:pt-5.5">
              <button
                type="submit"
                disabled={isInviting}
                className="inline-flex min-h-9 pointer-coarse:min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
              >
                {isInviting ? <SpinnerIcon /> : null}
                <span>{isInviting ? 'Adding...' : 'Add member'}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section
        aria-label="Project members"
        className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-zinc-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
            Team members ({members.length})
          </h2>
        </div>

        {actionError ? (
          <div
            role="alert"
            className="mx-5 mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
          >
            <ErrorIcon />
            <span>{actionError}</span>
          </div>
        ) : null}

        <ul role="list" className="divide-y divide-slate-200 dark:divide-zinc-800">
          {members.map((member) => {
            const isSelf = member.userId === currentUserId;
            const isOwner = member.role === 'OWNER';
            const roleStyle = ROLE_META[member.role];
            const isUpdating = updatingMemberId === member.id;

            return (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar user={member.user} size="md" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-50">
                      {member.user.name}
                      {isSelf ? (
                        <span className="ml-2 text-xs font-normal text-slate-500 dark:text-zinc-400">
                          (You)
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
                      {member.user.jobTitle ? (
                        <span>{member.user.jobTitle}, </span>
                      ) : null}
                      {member.user.email}
                    </p>
                    {member.user.bio ? (
                      <p className="mt-1 max-w-prose text-xs text-slate-600 dark:text-zinc-400">
                        {member.user.bio}
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {canUpdateRole && !isOwner ? (
                    <select
                      aria-label={`Role for ${member.user.name}`}
                      disabled={isUpdating}
                      value={member.role}
                      onChange={(e) =>
                        handleRoleChange(
                          member,
                          e.target.value as AssignableRole,
                        )
                      }
                      className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                    >
                      {ASSIGNABLE_ROLES.map((r) => (
                        <option key={r} value={r}>
                          {ROLE_META[r].label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span
                      className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleStyle.badgeClass}`}
                    >
                      {roleStyle.label}
                    </span>
                  )}

                  {canRemoveMember && !isOwner ? (
                    <button
                      type="button"
                      onClick={() => setMemberToRemove(member)}
                      className="inline-flex min-h-9 cursor-pointer items-center rounded-lg px-3 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400 dark:hover:bg-red-950/60"
                    >
                      Remove
                    </button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title="Remove team member"
        description={
          memberToRemove
            ? `Remove ${memberToRemove.user.name} (${memberToRemove.user.email}) from this project? They will immediately lose access to tasks and settings.`
            : ''
        }
        confirmLabel="Remove member"
        onClose={() => setMemberToRemove(null)}
        onConfirm={handleConfirmRemove}
      />
    </div>
  );
}

