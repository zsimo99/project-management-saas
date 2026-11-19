'use client';

import { useId, useState, type FormEvent } from 'react';
import { ApiError, groupsApi } from '@/lib/api';
import type { MemberGroup, ProjectMember } from '@/lib/types';
import { getAvatarToneClass, getInitials } from '@/lib/ui-helpers';
import { ConfirmDialog } from './confirm-dialog';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

interface ProjectGroupsPanelProps {
  projectId: string;
  groups: MemberGroup[];
  members: ProjectMember[];
  canManageGroups: boolean;
  onGroupCreated: (group: MemberGroup) => void;
  onGroupUpdated: (group: MemberGroup) => void;
  onGroupDeleted: (groupId: string) => void;
}

export function ProjectGroupsPanel({
  projectId,
  groups,
  members,
  canManageGroups,
  onGroupCreated,
  onGroupUpdated,
  onGroupDeleted,
}: ProjectGroupsPanelProps) {
  const [newName, setNewName] = useState('');
  const [newMemberIds, setNewMemberIds] = useState<string[]>([]);
  const [isCreating, setIsCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editMemberIds, setEditMemberIds] = useState<string[]>([]);
  const [isSavingEdit, setIsSavingEdit] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const [groupToDelete, setGroupToDelete] = useState<MemberGroup | null>(null);

  const newGroupNameId = useId();
  const editGroupNameId = useId();

  const toggleId = (list: string[], id: string): string[] =>
    list.includes(id) ? list.filter((item) => item !== id) : [...list, id];

  const handleCreateGroup = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setCreateError('Enter a group name.');
      return;
    }

    setCreateError(null);
    setIsCreating(true);
    try {
      const created = await groupsApi.create(projectId, {
        name: trimmed,
        memberIds: newMemberIds,
      });
      onGroupCreated(created);
      setNewName('');
      setNewMemberIds([]);
    } catch (err) {
      setCreateError(
        err instanceof ApiError ? err.message : 'Failed to create group.',
      );
    } finally {
      setIsCreating(false);
    }
  };

  const startEditing = (group: MemberGroup) => {
    setActionError(null);
    setEditingGroupId(group.id);
    setEditName(group.name);
    setEditMemberIds(group.members.map((m) => m.id));
  };

  const cancelEditing = () => {
    setEditingGroupId(null);
    setEditName('');
    setEditMemberIds([]);
  };

  const handleSaveEdit = async (
    event: FormEvent<HTMLFormElement>,
    groupId: string,
  ) => {
    event.preventDefault();
    const trimmed = editName.trim();
    if (!trimmed) {
      setActionError('Group name cannot be empty.');
      return;
    }

    setActionError(null);
    setIsSavingEdit(true);
    try {
      const updated = await groupsApi.update(projectId, groupId, {
        name: trimmed,
        memberIds: editMemberIds,
      });
      onGroupUpdated(updated);
      cancelEditing();
    } catch (err) {
      setActionError(
        err instanceof ApiError ? err.message : 'Failed to update group.',
      );
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!groupToDelete) {
      return;
    }
    await groupsApi.remove(projectId, groupToDelete.id);
    if (editingGroupId === groupToDelete.id) {
      cancelEditing();
    }
    onGroupDeleted(groupToDelete.id);
  };

  return (
    <div className="space-y-6">
      {canManageGroups ? (
        <section
          aria-label="Create member group"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
        >
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
            Create member group
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-zinc-400">
            Group project members (e.g. Frontend, QA, Design) for quick multi-assignment on tasks.
          </p>

          {createError ? (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
            >
              <ErrorIcon />
              <span>{createError}</span>
            </div>
          ) : null}

          <form
            method="POST"
            onSubmit={handleCreateGroup}
            noValidate
            className="mt-4 space-y-4"
          >
            <div className="flex flex-col gap-1.5 sm:max-w-sm">
              <label
                htmlFor={newGroupNameId}
                className="text-xs font-medium text-slate-800 dark:text-zinc-200"
              >
                Group name <span aria-hidden="true">*</span>
              </label>
              <input
                id={newGroupNameId}
                name="groupName"
                type="text"
                required
                maxLength={80}
                placeholder="e.g. Frontend Squad"
                value={newName}
                onChange={(e) => {
                  setNewName(e.target.value);
                  setCreateError(null);
                }}
                className="min-h-11 w-full rounded-xl border border-slate-400 bg-white px-3.5 py-2 text-base text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50"
              />
            </div>

            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-slate-800 dark:text-zinc-200">
                Members ({newMemberIds.length} selected)
              </legend>
              <div className="flex flex-wrap gap-2">
                {members.map((member) => {
                  const checked = newMemberIds.includes(member.userId);
                  return (
                    <label
                      key={member.userId}
                      className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                        checked
                          ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setNewMemberIds((prev) =>
                            toggleId(prev, member.userId),
                          )
                        }
                        className="h-3.5 w-3.5 rounded accent-indigo-600 dark:accent-indigo-400"
                      />
                      <span>{member.user.name}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>

            <div>
              <button
                type="submit"
                disabled={isCreating}
                className="inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isCreating ? <SpinnerIcon /> : null}
                <span>{isCreating ? 'Creating...' : 'Create group'}</span>
              </button>
            </div>
          </form>
        </section>
      ) : null}

      <section
        aria-label="Member groups"
        className="rounded-2xl border border-slate-200 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-zinc-800">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-50">
            Member groups ({groups.length})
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

        {groups.length === 0 ? (
          <p className="px-5 py-6 text-sm text-slate-500 dark:text-zinc-400">
            No member groups yet.
            {canManageGroups
              ? ' Create a group above to assign multiple teammates at once.'
              : ''}
          </p>
        ) : (
          <ul
            role="list"
            className="divide-y divide-slate-200 dark:divide-zinc-800"
          >
            {groups.map((group) => {
              const isEditing = editingGroupId === group.id;

              return (
                <li key={group.id} className="px-5 py-4">
                  {isEditing ? (
                    <form
                      method="POST"
                      onSubmit={(e) => void handleSaveEdit(e, group.id)}
                      className="space-y-3"
                    >
                      <div className="flex flex-col gap-1.5 sm:max-w-sm">
                        <label
                          htmlFor={editGroupNameId}
                          className="text-xs font-medium text-slate-800 dark:text-zinc-200"
                        >
                          Group name
                        </label>
                        <input
                          id={editGroupNameId}
                          type="text"
                          required
                          maxLength={80}
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="min-h-10 w-full rounded-xl border border-slate-400 bg-white px-3 py-1.5 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-600 dark:bg-zinc-950 dark:text-zinc-50"
                        />
                      </div>

                      <fieldset className="space-y-1.5">
                        <legend className="text-xs font-medium text-slate-700 dark:text-zinc-300">
                          Members ({editMemberIds.length} selected)
                        </legend>
                        <div className="flex flex-wrap gap-2">
                          {members.map((member) => {
                            const checked = editMemberIds.includes(
                              member.userId,
                            );
                            return (
                              <label
                                key={member.userId}
                                className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                                  checked
                                    ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/60 dark:text-indigo-200'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-300 dark:hover:bg-zinc-800'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() =>
                                    setEditMemberIds((prev) =>
                                      toggleId(prev, member.userId),
                                    )
                                  }
                                  className="h-3.5 w-3.5 rounded accent-indigo-600 dark:accent-indigo-400"
                                />
                                <span>{member.user.name}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="submit"
                          disabled={isSavingEdit}
                          className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60"
                        >
                          {isSavingEdit ? <SpinnerIcon /> : null}
                          <span>Save group</span>
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditing}
                          className="inline-flex min-h-9 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0 flex-1 space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-50">
                            {group.name}
                          </h3>
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {group.members.length}{' '}
                            {group.members.length === 1 ? 'member' : 'members'}
                          </span>
                        </div>

                        {group.members.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5">
                            {group.members.map((member) => (
                              <span
                                key={member.id}
                                className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 py-0.5 pr-2.5 pl-1 text-xs text-slate-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300"
                              >
                                <span
                                  aria-hidden="true"
                                  className={`inline-flex h-4.5 w-4.5 items-center justify-center rounded-full text-[9px] font-bold ${getAvatarToneClass(
                                    member.id,
                                  )}`}
                                >
                                  {getInitials(member.name, member.email)}
                                </span>
                                <span>{member.name}</span>
                              </span>
                            ))}
                          </div>
                        ) : (
                          <p className="text-xs text-slate-400 italic dark:text-zinc-500">
                            No members in this group yet.
                          </p>
                        )}
                      </div>

                      {canManageGroups ? (
                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => startEditing(group)}
                            className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setGroupToDelete(group)}
                            className="inline-flex min-h-8 cursor-pointer items-center rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-900/60 dark:bg-zinc-900 dark:text-red-400 dark:hover:bg-red-950/60"
                          >
                            Delete
                          </button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(groupToDelete)}
        title="Delete member group"
        description={
          groupToDelete
            ? `Delete "${groupToDelete.name}"? Existing task assignments will not be removed.`
            : ''
        }
        confirmLabel="Delete group"
        onClose={() => setGroupToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
