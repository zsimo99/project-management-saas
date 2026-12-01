'use client';

import { create } from 'zustand';
import { authApi } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

interface AuthState {
  user: AuthUser | null;
  isLoading: boolean;
  hasInitialized: boolean;
  initAuth: (signal?: AbortSignal) => Promise<AuthUser | null>;
  login: (input: { email: string; password: string }) => Promise<AuthUser>;
  register: (input: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthUser>;
  logout: () => Promise<void>;
  setUser: (user: AuthUser) => void;
  clearAuth: () => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  isLoading: true,
  hasInitialized: false,

  initAuth: async (signal?: AbortSignal) => {
    set({ isLoading: true });
    try {
      const currentUser = await authApi.me(signal);
      if (!signal?.aborted) {
        set({ user: currentUser, isLoading: false, hasInitialized: true });
      }
      return currentUser;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return null;
      }
      if (!signal?.aborted) {
        set({ user: null, isLoading: false, hasInitialized: true });
      }
      return null;
    }
  },

  login: async (input) => {
    const result = await authApi.login(input);
    set({ user: result.user, isLoading: false, hasInitialized: true });
    return result.user;
  },

  register: async (input) => {
    const result = await authApi.register(input);
    set({ user: result.user, isLoading: false, hasInitialized: true });
    return result.user;
  },

  logout: async () => {
    try {
      await authApi.logout();
    } finally {
      set({ user: null, isLoading: false, hasInitialized: true });
    }
  },

  setUser: (user) => {
    set({ user });
  },

  clearAuth: () => {
    set({ user: null, isLoading: false, hasInitialized: true });
  },
}));

