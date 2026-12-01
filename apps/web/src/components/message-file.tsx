'use client';

import { useState, type MouseEvent } from 'react';
import { Icon } from './ui-icons';
import { chatApi } from '@/lib/api';
import { formatFileSize, isSignedUrlExpired } from '@/lib/attachments';
import type { ChatAttachment } from '@/lib/types';

/**
 * A file in a chat message. View links last 15 minutes but a chat can stay open all
 * day, so an expired link is replaced when it is needed. The API checks access again.
 */
export function MessageFile({ attachment }: { attachment: ChatAttachment }) {
  const { id, fileName, mimeType, size } = attachment;
  const [refreshed, setRefreshed] = useState<{
    from: string | null;
    url: string | null;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  const url =
    refreshed && refreshed.from === attachment.url
      ? refreshed.url
      : attachment.url;

  const refresh = async () => {
    try {
      const fresh = await chatApi.attachmentUrl(id);
      setRefreshed({ from: attachment.url, url: fresh.url });
      setFailed(fresh.url === null);
      return fresh.url;
    } catch {
      setFailed(true);
      return null;
    }
  };

  const handleClick = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (url && !isSignedUrlExpired(url)) {
      return;
    }
    event.preventDefault();
    // Opened before waiting, otherwise the browser blocks it as a popup
    const tab = window.open('', '_blank');
    if (tab) {
      tab.opener = null;
    }
    const fresh = await refresh();
    if (fresh && tab) {
      tab.location.href = fresh;
    } else {
      tab?.close();
    }
  };

  const handleImageError = () => {
    if (!refreshed) {
      void refresh();
    } else {
      setFailed(true);
    }
  };

  const isImage = mimeType.startsWith('image/') && url && !failed;

  return (
    <a
      href={url ?? '#'}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => void handleClick(e)}
      className={`block max-w-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 ${
        isImage
          ? ''
          : 'border border-slate-200 bg-white px-3 py-2 text-xs text-slate-800 hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800'
      }`}
    >
      {isImage ? (
        // Fixed height, so loading images do not shift the conversation
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={fileName}
          onError={handleImageError}
          className="h-48 max-w-full rounded-xl border border-slate-200 bg-white object-contain dark:border-zinc-700 dark:bg-zinc-950"
        />
      ) : (
        <span className="flex items-center gap-2">
          <Icon name="file" className="h-5 w-5 text-slate-500 dark:text-zinc-400" />
          <span className="truncate font-medium">{fileName}</span>
          <span className="shrink-0 text-slate-600 dark:text-zinc-400">
            {failed ? 'Unavailable' : formatFileSize(size)}
          </span>
        </span>
      )}
    </a>
  );
}
