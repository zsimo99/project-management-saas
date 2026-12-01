'use client';

import { useId, useRef, useState, type FormEvent, type RefObject } from 'react';
import { ApiError, projectsApi } from '@/lib/api';
import type { Project } from '@/lib/types';
import { ModalDialog } from './modal-dialog';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

interface ProjectFormDialogProps {
  open: boolean;
  project?: Project | null;
  onClose: () => void;
  onSaved: (project: Project) => void;
}

function validateName(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return 'Enter a project name.';
  }
  if (trimmed.length > 100) {
    return 'Project name must be 100 characters or fewer.';
  }
  return undefined;
}

function ProjectFormContent({
  project,
  nameInputRef,
  onClose,
  onSaved,
}: {
  project?: Project | null;
  nameInputRef: RefObject<HTMLInputElement | null>;
  onClose: () => void;
  onSaved: (project: Project) => void;
}) {
  const isEdit = Boolean(project);

  const [name, setName] = useState(project?.name ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [nameDirty, setNameDirty] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const nameId = useId();
  const nameHintId = useId();
  const nameErrorId = useId();
  const descId = useId();
  const descHintId = useId();

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setServerError(null);

    const nextNameError = validateName(name);
    if (nextNameError) {
      setNameDirty(true);
      setNameError(nextNameError);
      nameInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      const saved =
        isEdit && project
          ? await projectsApi.update(project.id, {
              name: name.trim(),
              description: description.trim(),
            })
          : await projectsApi.create({
              name: name.trim(),
              description: description.trim() || undefined,
            });

      onSaved(saved);
      onClose();
    } catch (err) {
      if (err instanceof ApiError) {
        setServerError(err.message);
      } else {
        setServerError('Failed to save project. Please try again.');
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
      className="space-y-5 p-6"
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
          htmlFor={nameId}
          className="text-sm font-medium text-slate-900 dark:text-zinc-100"
        >
          Project name <span aria-hidden="true">*</span>
        </label>
        <span
          id={nameHintId}
          className="text-xs text-slate-600 dark:text-zinc-400"
        >
          Up to 100 characters.
        </span>
        <input
          ref={nameInputRef}
          id={nameId}
          name="name"
          type="text"
          required
          maxLength={100}
          autoFocus
          enterKeyHint="next"
          placeholder="e.g. Q4 Product Launch"
          value={name}
          onChange={(e) => {
            const nextVal = e.target.value;
            setName(nextVal);
            setNameDirty(true);
            setServerError(null);
            if (nameError) {
              setNameError(validateName(nextVal));
            }
          }}
          onBlur={() => {
            if (nameDirty) {
              setNameError(validateName(name));
            }
          }}
          aria-invalid={nameError ? 'true' : 'false'}
          aria-describedby={
            nameError ? `${nameHintId} ${nameErrorId}` : nameHintId
          }
          className="min-h-9 pointer-coarse:min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 aria-[invalid=true]:border-red-600 aria-[invalid=true]:bg-red-50/40 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400 dark:aria-[invalid=true]:border-red-500 dark:aria-[invalid=true]:bg-red-950/20"
        />
        {nameError ? (
          <div
            id={nameErrorId}
            className="mt-0.5 flex items-start gap-1.5 text-sm text-red-700 dark:text-red-300"
          >
            <ErrorIcon />
            <span>{nameError}</span>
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
        <span
          id={descHintId}
          className="text-xs text-slate-600 dark:text-zinc-400"
        >
          Optional summary, up to 500 characters.
        </span>
        <textarea
          id={descId}
          name="description"
          rows={3}
          maxLength={500}
          placeholder="Goals, scope, or team notes..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          aria-describedby={descHintId}
          className="w-full resize-y rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm pointer-coarse:text-base text-slate-900 placeholder:text-slate-400 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50 dark:focus-visible:outline-indigo-400"
        />
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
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
          <span>
            {isSubmitting
              ? isEdit
                ? 'Saving...'
                : 'Creating...'
              : isEdit
                ? 'Save changes'
                : 'Create project'}
          </span>
        </button>
      </div>
    </form>
  );
}

export function ProjectFormDialog({
  open,
  project,
  onClose,
  onSaved,
}: ProjectFormDialogProps) {
  const nameInputRef = useRef<HTMLInputElement>(null);
  const title = project ? 'Edit project' : 'New project';

  return (
    <ModalDialog
      open={open}
      title={title}
      onClose={onClose}
      initialFocusRef={nameInputRef}
    >
      {open ? (
        <ProjectFormContent
          key={project?.id ?? 'create'}
          project={project}
          nameInputRef={nameInputRef}
          onClose={onClose}
          onSaved={onSaved}
        />
      ) : null}
    </ModalDialog>
  );
}

