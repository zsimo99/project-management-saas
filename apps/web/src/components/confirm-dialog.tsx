'use client';

import { useRef, useState } from 'react';
import { ModalDialog } from './modal-dialog';
import { ErrorIcon, SpinnerIcon } from './ui-icons';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  busyLabel?: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  busyLabel = 'Deleting...',
  onClose,
  onConfirm,
}: ConfirmDialogProps) {
  // Put initial focus on the safe action (Cancel) for destructive confirmations
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleClose = () => {
    setError(null);
    onClose();
  };

  const handleConfirm = async () => {
    setError(null);
    setIsConfirming(true);
    try {
      await onConfirm();
      handleClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Action failed. Please try again.',
      );
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <ModalDialog
      open={open}
      title={title}
      onClose={handleClose}
      initialFocusRef={cancelButtonRef}
      maxWidthClass="w-[min(calc(100%-2rem),28rem)]"
    >
      <div className="space-y-5 p-6">
        <p className="text-sm leading-relaxed text-slate-600 dark:text-zinc-400">
          {description}
        </p>

        {error ? (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
          >
            <ErrorIcon />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button
            ref={cancelButtonRef}
            type="button"
            autoFocus
            onClick={handleClose}
            disabled={isConfirming}
            className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800 dark:focus-visible:outline-indigo-400"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isConfirming}
            className="inline-flex min-h-9 pointer-coarse:min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-sm font-medium text-white shadow-xs transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isConfirming ? <SpinnerIcon /> : null}
            <span>{isConfirming ? busyLabel : confirmLabel}</span>
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}

