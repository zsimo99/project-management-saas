'use client';

import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ApiError, tasksApi } from '@/lib/api';
import { plainDateToUtcIso } from '@/lib/date';
import { TASK_PRIORITY_META, TASK_STATUS_COLUMNS } from '@/lib/permissions';
import type {
  Label,
  MemberGroup,
  ProjectMember,
  Task,
  TaskPriority,
  TaskStatus,
} from '@/lib/types';
import { getLabelChipStyle } from '@/lib/ui-helpers';
import { AssigneePicker } from './assignee-picker';
import { ModalDialog } from './modal-dialog';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

interface TaskDialogProps {
  open: boolean;
  projectId: string;
  members: ProjectMember[];
  groups?: MemberGroup[];
  labels?: Label[];
  defaultStatus?: TaskStatus;
  onClose: () => void;
  onCreated: (task: Task) => void;
}

function validateTitle(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Enter a task title.';
  }
  if (trimmed.length > 200) {
    return 'Task title must be 200 characters or fewer.';
  }
  return undefined;
}

function TaskFormContent({
  projectId,
  members,
  groups,
  labels,
  defaultStatus,
  titleInputRef,
  onClose,
  onCreated,
}: {
  projectId: string;
  members: ProjectMember[];
  groups: MemberGroup[];
  labels: Label[];
  defaultStatus: TaskStatus;
  titleInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onCreated: (task: Task) => void;
}) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<TaskStatus>(defaultStatus);
  const [priority, setPriority] = useState<TaskPriority>('MEDIUM');
  const [dueDate, setDueDate] = useState('');
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<string[]>([]);
  const [selectedLabelIds, setSelectedLabelIds] = useState<string[]>([]);

  const [titleDirty, setTitleDirty] = useState(false);
  const [titleError, setTitleError] = useState<string | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleId = useId();
  const titleHintId = useId();
  const titleErrorId = useId();
  const descId = useId();
  const statusId = useId();
  const priorityId = useId();
  const dueDateId = useId();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const nextTitleError = validateTitle(title);
    if (nextTitleError) {
      setTitleDirty(true);
      setTitleError(nextTitleError);
      titleInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const isoDueDate = dueDate ? await plainDateToUtcIso(dueDate) : undefined;

      const created = await tasksApi.create(projectId, {
        title: title.trim(),
        description: description.trim() || undefined,
        status,
        priority,
        dueDate: isoDueDate,
        assigneeIds:
          selectedAssigneeIds.length > 0 ? selectedAssigneeIds : undefined,
        labelIds: selectedLabelIds.length > 0 ? selectedLabelIds : undefined,
      });
      onCreated(created);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Failed to create task. Please try again.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <form
      method="POST"
      onSubmit={handleSubmit}
      noValidate
      className="space-y-4 p-6"
    >
      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <ErrorIcon />
          <span>{serverError}</span>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={titleId}
          className="text-sm font-medium text-slate-900 dark:text-zinc-100"
        >
          Title <span aria-hidden="true">*</span>
        </label>
        <span
          id={titleHintId}
          className="text-xs text-slate-600 dark:text-zinc-400"
        >
          Clear, actionable summary (up to 200 characters).
        </span>
        <input
          ref={titleInputRef}
          id={titleId}
          name="title"
          type="text"
          required
          maxLength={200}
          autoFocus
          placeholder="e.g. Implement Kanban drag-and-drop"
          value={title}
          onChange={(e) => {
            const nextVal = e.target.value;
            setTitle(nextVal);
            setTitleDirty(true);
            setServerError(null);
            if (titleError) {
              setTitleError(validateTitle(nextVal));
            }
          }}
          onBlur={() => {
            if (titleDirty) {
              setTitleError(validateTitle(title));
            }
          }}
          aria-invalid={titleError ? 'true' : 'false'}
          aria-describedby={
            titleError ? `${titleHintId} ${titleErrorId}` : titleHintId
          }
          className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-[invalid=true]:border-red-600 aria-[invalid=true]:bg-red-50/40 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400 dark:aria-[invalid=true]:border-red-500 dark:aria-[invalid=true]:bg-red-950/20"
        />
        {titleError ? (
          <div
            id={titleErrorId}
            className="mt-0.5 flex items-start gap-1.5 text-sm text-red-700 dark:text-red-300"
          >
            <ErrorIcon />
            <span>{titleError}</span>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={descId}
          className="text-sm font-medium text-slate-900 dark:text-zinc-100"
        >
          Description
        </label>
        <textarea
          id={descId}
          name="description"
          rows={3}
          maxLength={2000}
          placeholder="Acceptance criteria, notes, or links..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={statusId}
            className="text-sm font-medium text-slate-900 dark:text-zinc-100"
          >
            Status
          </label>
          <select
            id={statusId}
            name="status"
            value={status}
            onChange={(e) => setStatus(e.target.value as TaskStatus)}
            className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm pointer-coarse:text-base text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
          >
            {TASK_STATUS_COLUMNS.map((col) => (
              <option key={col.value} value={col.value}>
                {col.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={priorityId}
            className="text-sm font-medium text-slate-900 dark:text-zinc-100"
          >
            Priority
          </label>
          <select
            id={priorityId}
            name="priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as TaskPriority)}
            className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm pointer-coarse:text-base text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
          >
            {(Object.keys(TASK_PRIORITY_META) as TaskPriority[]).map((p) => (
              <option key={p} value={p}>
                {TASK_PRIORITY_META[p].label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor={dueDateId}
            className="text-sm font-medium text-slate-900 dark:text-zinc-100"
          >
            Due date
          </label>
          <input
            id={dueDateId}
            name="dueDate"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm pointer-coarse:text-base text-slate-900 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
          />
        </div>
      </div>

      <AssigneePicker
        members={members}
        groups={groups}
        selectedIds={selectedAssigneeIds}
        onChange={setSelectedAssigneeIds}
      />

      {labels.length > 0 ? (
        <div className="flex flex-col gap-2">
          <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">
            Labels
          </span>
          <div className="flex flex-wrap gap-2">
            {labels.map((label) => {
              const selected = selectedLabelIds.includes(label.id);
              return (
                <button
                  key={label.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={() =>
                    setSelectedLabelIds((prev) =>
                      prev.includes(label.id)
                        ? prev.filter((id) => id !== label.id)
                        : [...prev, label.id],
                    )
                  }
                  style={getLabelChipStyle(label.color)}
                  className={`inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium text-slate-900 transition-all focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-zinc-100 ${
                    selected
                      ? 'ring-2 ring-indigo-500/75 ring-offset-1 dark:ring-indigo-400/75 dark:ring-offset-zinc-900'
                      : 'opacity-75 hover:opacity-100'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: label.color }}
                  />
                  <span>{label.name}</span>
                  {selected ? (
                    <span
                      aria-hidden="true"
                      className="text-[10px] font-bold text-indigo-700 dark:text-indigo-300"
                    >
                      ✓
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="sticky bottom-0 -mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 bg-white px-6 py-3 dark:border-zinc-800 dark:bg-zinc-900">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-indigo-400"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting}
          className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:focus-visible:outline-indigo-400"
        >
          {isSubmitting ? <SpinnerIcon /> : null}
          <span>{isSubmitting ? 'Creating...' : 'Create task'}</span>
        </button>
      </div>
    </form>
  );
}

export function TaskDialog({
  open,
  projectId,
  members,
  groups = [],
  labels = [],
  defaultStatus = 'TODO',
  onClose,
  onCreated,
}: TaskDialogProps) {
  const titleInputRef = useRef<HTMLInputElement>(null);

  return (
    <ModalDialog
      open={open}
      title="New task"
      onClose={onClose}
      initialFocusRef={titleInputRef}
      maxWidthClass="w-[min(calc(100%-2rem),38rem)]"
    >
      {open ? (
        <TaskFormContent
          key={`create-${defaultStatus}`}
          projectId={projectId}
          members={members}
          groups={groups}
          labels={labels}
          defaultStatus={defaultStatus}
          titleInputRef={titleInputRef}
          onClose={onClose}
          onCreated={onCreated}
        />
      ) : null}
    </ModalDialog>
  );
}
