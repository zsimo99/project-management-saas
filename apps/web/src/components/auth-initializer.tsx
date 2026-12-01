'use client';

import { useEffect } from 'react';
import { useAuthStore } from '@/store/auth-store';
import { SESSION_ENDED_EVENT } from '@/lib/api';
import { ensureTemporal } from '@/lib/date';

/**
 * Triggers the initial GET /auth/me session check once when the app mounts.
 * Renders null so root layout children stay decoupled from a Client Context wrapper.
 */
export function AuthInitializer() {
  useEffect(() => {
    const controller = new AbortController();
    void ensureTemporal();
    void useAuthStore.getState().initAuth(controller.signal);

    const handleSessionEnded = () => useAuthStore.getState().clearAuth();
    window.addEventListener(SESSION_ENDED_EVENT, handleSessionEnded);

    return () => {
      window.removeEventListener(SESSION_ENDED_EVENT, handleSessionEnded);
      controller.abort();
    };
  }, []);

  return null;
}

