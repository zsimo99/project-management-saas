import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import boardLight from '@/assets/board-light.png';
import { APP_NAME } from '@/lib/app-name';
import { BrandMark } from './ui-icons';

export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen flex-1 bg-white lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] dark:bg-zinc-950">
      <main className="flex flex-col px-6 py-6 sm:px-10">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 self-start rounded-lg text-sm font-semibold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600 dark:text-zinc-50"
        >
          <BrandMark />
          <span>{APP_NAME}</span>
        </Link>
        <div className="m-auto w-full max-w-sm py-10">{children}</div>
      </main>

      <aside className="relative hidden overflow-hidden bg-indigo-950 lg:block">
        <p className="max-w-lg px-14 pt-16 text-3xl leading-tight font-semibold tracking-tight text-balance text-white">
          See what the team is working on, and talk about it in the same place.
        </p>
        {/* Decorative: the same board is described on the home page */}
        <Image
          src={boardLight}
          alt=""
          priority
          className="absolute top-56 left-14 w-[68rem] max-w-none rounded-xl shadow-2xl"
        />
      </aside>
    </div>
  );
}
