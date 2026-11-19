'use client';

import { useId } from 'react';
import { ROLE_META } from '@/lib/permissions';
import type { MemberGroup, ProjectMember } from '@/lib/types';
import { getAvatarToneClass, getInitials } from '@/lib/ui-helpers';

interface AssigneePickerProps {
  members: ProjectMember[];
  groups: MemberGroup[];
  selectedIds: string[];
  onChange: (nextIds: string[]) => void;
  disabled?: boolean;
  label?: string;
}

export function AssigneePicker({
  members,
  groups,
  selectedIds,
  onChange,
  disabled = false,
  label = 'Assignees',
}: AssigneePickerProps) {
  const headingId = useId();
  const selectedSet = new Set(selectedIds);

  const handleToggleMember = (userId: string) => {
    if (disabled) {
      return;
    }
    if (selectedSet.has(userId)) {
      onChange(selectedIds.filter((id) => id !== userId));
    } else {
      onChange([...selectedIds, userId]);
    }
  };

  const handleToggleGroup = (group: MemberGroup) => {
    if (disabled || group.members.length === 0) {
      return;
    }
    const groupMemberIds = group.members.map((m) => m.id);
    const allSelected = groupMemberIds.every((id) => selectedSet.has(id));

    if (allSelected) {
      const removeSet = new Set(groupMemberIds);
      onChange(selectedIds.filter((id) => !removeSet.has(id)));
    } else {
      const next = new Set(selectedIds);
      for (const id of groupMemberIds) {
        next.add(id);
      }
      onChange(Array.from(next));
    }
  };

  return (
    <fieldset
      aria-labelledby={headingId}
      disabled={disabled}
      className="space-y-2.5 rounded-xl border border-slate-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <legend
            id={headingId}
            className="text-xs font-semibold tracking-wide text-slate-600 uppercase dark:text-zinc-400"
          >
            {label}
          </legend>
          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-700 dark:bg-zinc-800 dark:text-zinc-300">
            {selectedIds.length > 0
              ? `${selectedIds.length} selected`
              : 'Unassigned'}
          </span>
        </div>

        {selectedIds.length > 0 && !disabled ? (
          <button
            type="button"
            onClick={() => onChange([])}
            className="cursor-pointer rounded-md px-2 py-0.5 text-xs font-medium text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100 dark:focus-visible:outline-indigo-400"
          >
            Clear
          </button>
        ) : null}
      </div>

      {groups.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
            Groups
          </p>
          <div className="flex flex-wrap gap-1.5">
            {groups.map((group) => {
              const hasMembers = group.members.length > 0;
              const allSelected =
                hasMembers &&
                group.members.every((member) => selectedSet.has(member.id));

              return (
                <button
                  key={group.id}
                  type="button"
                  aria-pressed={allSelected}
                  disabled={disabled || !hasMembers}
                  onClick={() => handleToggleGroup(group)}
                  className={`inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:focus-visible:outline-indigo-400 ${
                    allSelected
                      ? 'border-indigo-500 bg-indigo-50 text-indigo-800 dark:border-indigo-400 dark:bg-indigo-950/70 dark:text-indigo-200'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-300 hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span>{group.name}</span>
                  <span className="rounded-full bg-white/80 px-1.5 py-0.25 text-[10px] tabular-nums text-slate-600 dark:bg-zinc-800 dark:text-zinc-300">
                    {group.members.length}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="space-y-1">
        <p className="text-[11px] font-medium text-slate-500 dark:text-zinc-400">
          Team members
        </p>
        {members.length === 0 ? (
          <p className="py-2 text-xs text-slate-500 dark:text-zinc-400">
            No project members available.
          </p>
        ) : (
          <div className="max-h-48 space-y-1 overflow-y-auto pr-1">
            {members.map((member) => {
              const checked = selectedSet.has(member.userId);
              const roleMeta = ROLE_META[member.role];

              return (
                <label
                  key={member.userId}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-2.5 py-1.5 text-sm transition-colors ${
                    checked
                      ? 'border-indigo-300 bg-indigo-50/60 dark:border-indigo-800/80 dark:bg-indigo-950/35'
                      : 'border-transparent hover:bg-slate-50 dark:hover:bg-zinc-900'
                  } ${disabled ? 'cursor-not-allowed opacity-60' : ''}`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={() => handleToggleMember(member.userId)}
                    className="h-4 w-4 shrink-0 rounded border-slate-300 accent-indigo-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-600 dark:accent-indigo-400"
                  />
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${getAvatarToneClass(
                      member.userId,
                    )}`}
                  >
                    {getInitials(member.user.name, member.user.email)}
                  </span>
                  <span className="min-w-0 flex-1 truncate text-xs font-medium text-slate-900 dark:text-zinc-100">
                    {member.user.name}
                  </span>
                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.25 text-[10px] font-medium ${roleMeta.badgeClass}`}
                  >
                    {roleMeta.label}
                  </span>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </fieldset>
  );
}
