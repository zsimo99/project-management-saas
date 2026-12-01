'use client';

import { useState } from 'react';
import { DevicesPanel } from '@/components/devices-panel';
import { PasswordForm } from '@/components/password-form';
import { ProfileForm } from '@/components/profile-form';
import { useAuthStore } from '@/store/auth-store';

export default function SettingsPage() {
  const user = useAuthStore((s) => s.user);
  // Changing the password logs out other devices, so the list is loaded again
  const [devicesKey, setDevicesKey] = useState(0);
  if (!user) {
    return null;
  }

  return (
    <main className="w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
      <h1 className="text-xl font-semibold tracking-tight text-slate-900 dark:text-zinc-50">
        Account settings
      </h1>
      <div className="mt-6 space-y-10">
        <ProfileForm key={user.id} user={user} />
        <PasswordForm
          user={user}
          onChanged={() => setDevicesKey((key) => key + 1)}
        />
        <DevicesPanel key={devicesKey} />
      </div>
    </main>
  );
}
