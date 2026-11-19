'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ApiError, projectsApi } from '@/lib/api';
import { formatTimestampDate } from '@/lib/date';
import { ROLE_META } from '@/lib/permissions';
import type { Project, ProjectRole } from '@/lib/types';
import { useAuthStore } from '@/store/auth-store';
import { RequireAuth } from '@/components/require-auth';
import { ProjectFormDialog } from '@/components/project-form-dialog';
import { ErrorIcon, SpinnerIcon } from '@/components/ui-icons';

function getProjectRole(project: Project, currentUserId?: string): ProjectRole {
  const memberRole = project.members?.[0]?.role;
  if (memberRole) {
    return memberRole;
  }
  return project.ownerId === currentUserId ? 'OWNER' : 'MEMBER';
}

function ProjectsDashboardContent() {
  const user = useAuthStore((s) => s.user);
  const [projects, setProjects] = useState<Project[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function loadProjects() {
      try {
        const list = await projectsApi.list(controller.signal);
        if (!controller.signal.aborted) {
          setProjects(list);
          setError(null);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'Failed to load your projects.',
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsLoading(false);
        }
      }
    }

    void loadProjects();

    return () => {
      controller.abort();
    };
  }, []);

  const handleRetry = async () => {
    setIsLoading(true);
    setError(null);
    try {
      const list = await projectsApi.list();
      setProjects(list);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Failed to load your projects.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleProjectCreated = (created: Project) => {
    const withRole: Project = created.members
      ? created
      : { ...created, members: [{ role: 'OWNER' }] };
    setProjects((prev) => [withRole, ...prev]);
  };

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl dark:text-zinc-50">
            Projects
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-zinc-400">
            Select a project workspace or create a new one for your team.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:focus-visible:outline-indigo-400"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 20 20"
            fill="currentColor"
            className="h-4 w-4"
          >
            <path d="M10.75 4.75a.75.75 0 0 0-1.5 0v4.5h-4.5a.75.75 0 0 0 0 1.5h4.5v4.5a.75.75 0 0 0 1.5 0v-4.5h4.5a.75.75 0 0 0 0-1.5h-4.5v-4.5Z" />
          </svg>
          <span>New project</span>
        </button>
      </div>

      {isLoading ? (
        <div
          aria-live="polite"
          className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400"
        >
          <SpinnerIcon className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
          <span>Loading projects...</span>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-300 bg-red-50 p-5 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <div className="flex items-start gap-2.5">
            <ErrorIcon />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={handleRetry}
            className="inline-flex min-h-10 cursor-pointer items-center rounded-lg border border-red-300 bg-white px-3.5 py-1.5 text-sm font-medium text-red-800 transition-colors hover:bg-red-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-red-700 dark:bg-red-950 dark:text-red-100 dark:hover:bg-red-900"
          >
            Try again
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-zinc-50">
            No projects yet
          </h2>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-600 dark:text-zinc-400">
            Create your first project to start inviting teammates and tracking
            tasks.
          </p>
          <button
            type="button"
            onClick={() => setIsCreateOpen(true)}
            className="mt-6 inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:focus-visible:outline-indigo-400"
          >
            Create your first project
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-5">
          {projects.map((project) => {
            const role = getProjectRole(project, user?.id);
            const roleStyle = ROLE_META[role];
            const updatedLabel = formatTimestampDate(project.updatedAt);

            return (
              <article
                key={project.id}
                className="project-card gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition-colors hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-indigo-700"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <h2 className="min-w-0 text-base font-semibold text-slate-900 dark:text-zinc-50">
                    <Link
                      href={`/projects/${project.id}`}
                      className="block truncate rounded-sm hover:text-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:hover:text-indigo-300 dark:focus-visible:outline-indigo-400"
                    >
                      {project.name}
                    </Link>
                  </h2>
                  <span
                    className={`shrink-0 rounded-full border px-2.5 py-0.5 text-xs font-medium ${roleStyle.badgeClass}`}
                  >
                    {roleStyle.label}
                  </span>
                </div>

                <p className="line-clamp-3 text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
                  {project.description || 'No description added yet.'}
                </p>

                <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-3 text-xs text-slate-500 dark:border-zinc-800 dark:text-zinc-400">
                  <span>Updated {updatedLabel}</span>
                  <Link
                    href={`/projects/${project.id}`}
                    aria-label={`Open ${project.name} workspace`}
                    className="inline-flex items-center gap-1 font-medium text-indigo-700 hover:text-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 dark:text-indigo-400 dark:hover:text-indigo-300 dark:focus-visible:outline-indigo-400"
                  >
                    <span>Open</span>
                    <span aria-hidden="true">→</span>
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ProjectFormDialog
        open={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSaved={handleProjectCreated}
      />
    </main>
  );
}

export default function ProjectsPage() {
  return (
    <RequireAuth>
      <ProjectsDashboardContent />
    </RequireAuth>
  );
}
