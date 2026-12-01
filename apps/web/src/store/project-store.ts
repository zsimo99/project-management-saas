'use client';

import { create } from 'zustand';
import { projectsApi } from '@/lib/api';
import type { Project } from '@/lib/types';

interface ProjectState {
  /** User the list belongs to, so one account never sees another's projects. */
  ownerId: string | null;
  projects: Project[];
  load: (userId: string) => Promise<void>;
}

/** Project list for navigation. Pages keep their own data and call `load` after changes. */
export const useProjectStore = create<ProjectState>((set, get) => ({
  ownerId: null,
  projects: [],

  load: async (userId) => {
    if (get().ownerId !== userId) {
      set({ ownerId: userId, projects: [] });
    }
    try {
      const projects = await projectsApi.list();
      if (get().ownerId === userId) {
        set({
          projects: projects.sort((a, b) => a.name.localeCompare(b.name)),
        });
      }
    } catch {
      // Navigation is a shortcut: the pages report loading errors themselves
    }
  },
}));
