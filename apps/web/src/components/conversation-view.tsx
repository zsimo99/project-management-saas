'use client';

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ApiError, chatApi, uploadFileToPresignedUrl } from '@/lib/api';
import {
  checkFiles,
  FILE_ACCEPT,
  formatFileSize,
  MAX_ATTACHMENTS,
} from '@/lib/attachments';
import type {
  ChatMessage,
  CommentAttachmentInput,
  Conversation,
  UserSummary,
} from '@/lib/types';

import { subscribeUserStream } from '@/lib/user-stream';
import { useChatStore } from '@/store/chat-store';
import { ConfirmDialog } from './confirm-dialog';
import { MessageFile } from './message-file';
import { Avatar } from './task-bits';
import { ErrorIcon, Icon, SpinnerIcon } from './ui-icons';

const MAX_MESSAGE_LENGTH = 4000;
const GROUP_WINDOW_MS = 5 * 60 * 1000;
const NEAR_BOTTOM_PX = 120;

const TIME_FORMAT = new Intl.DateTimeFormat(undefined, {
  hour: 'numeric',
  minute: '2-digit',
});
const DAY_FORMAT = new Intl.DateTimeFormat(undefined, {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
});

interface PendingFile {
  id: string;
  file: File;
  /** Set once uploaded, so a retry does not upload it again. */
  uploaded?: CommentAttachmentInput;
}

interface PendingMessage {
  clientId: string;
  content: string;
  mentionedUserIds: string[];
  files: PendingFile[];
  failed: boolean;
  error?: string;
}

function mergeMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  const byId = new Map(current.map((m) => [m.id, m]));
  for (const message of incoming) {
    byId.set(message.id, message);
  }
  return [...byId.values()].sort(
    (a, b) =>
      a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

/** Highlights "@Name" for people in the conversation. */
function renderContent(
  content: string,
  participants: UserSummary[],
): ReactNode {
  if (participants.length === 0 || !content.includes('@')) {
    return content;
  }
  const names = participants
    .map((p) => p.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .sort((a, b) => b.length - a.length);
  return content.split(new RegExp(`(@(?:${names.join('|')}))`, 'g')).map(
    (part, index) =>
      index % 2 === 1 ? (
        <span
          key={index}
          className="rounded bg-indigo-100 px-1 font-medium text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200"
        >
          {part}
        </span>
      ) : (
        part
      ),
  );
}

/** Render with `key={conversation.id}` so state never leaks between conversations. */
export function ConversationView({
  conversation,
  currentUser,
  onUnavailable,
  headerStart,
}: {
  conversation: Conversation;
  currentUser: UserSummary;
  /** Called when access was lost (e.g. removed from the project). */
  onUnavailable?: () => void;
  headerStart?: ReactNode;
}) {
  const conversationId = conversation.id;
  const userId = currentUser.id;
  const noteMessage = useChatStore((s) => s.noteMessage);
  const setUnread = useChatStore((s) => s.setUnread);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState<PendingMessage[]>([]);
  const [participants, setParticipants] = useState<UserSummary[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingOlder, setIsLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [fileError, setFileError] = useState<string | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(
    null,
  );
  const [toDelete, setToDelete] = useState<ChatMessage | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const stickToBottomRef = useRef(true);
  const restoreHeightRef = useRef<number | null>(null);
  const lastMarkedRef = useRef<string | null>(null);
  const mentionListId = useId();

  const loadLatest = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const [page, people] = await Promise.all([
          chatApi.listMessages(conversationId, undefined, signal),
          chatApi.listParticipants(conversationId, signal),
        ]);
        if (signal?.aborted) {
          return;
        }
        // Replace instead of merging: edits and deletions may have been missed.
        setMessages(page.items);
        setHasMore(page.hasMore);
        setParticipants(people);
        setError(null);
      } catch (err) {
        if (signal?.aborted) {
          return;
        }
        if (err instanceof ApiError && err.status === 404) {
          onUnavailable?.();
        }
        setError(errorText(err, 'Unable to load messages.'));
      } finally {
        if (!signal?.aborted) {
          setIsLoading(false);
        }
      }
    },
    [conversationId, onUnavailable],
  );

  useEffect(() => {
    const controller = new AbortController();
    // Subscribe before loading so nothing sent in between is lost.
    const buffered: ChatMessage[] = [];
    let loaded = false;

    const unsubscribe = subscribeUserStream(userId, {
      onEvent: (event) => {
        if (
          (event.type !== 'chat.message.created' &&
            event.type !== 'chat.message.updated') ||
          event.conversationId !== conversationId
        ) {
          return;
        }
        const { message } = event;
        if (!loaded) {
          buffered.push(message);
          return;
        }
        if (event.type === 'chat.message.created') {
          setMessages((prev) => mergeMessages(prev, [message]));
          setPending((prev) =>
            prev.filter((p) => p.clientId !== message.clientId),
          );
        } else {
          // An older message that is not loaded must not appear out of context.
          setMessages((prev) =>
            prev.map((m) => (m.id === message.id ? message : m)),
          );
        }
      },
      onReconnect: () => void loadLatest(controller.signal),
    });

    void loadLatest(controller.signal).then(() => {
      loaded = true;
      if (!controller.signal.aborted && buffered.length > 0) {
        setMessages((prev) => mergeMessages(prev, buffered));
      }
    });

    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [conversationId, userId, loadLatest]);

  // Keep the view pinned to the newest message, or in place after loading older ones
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) {
      return;
    }
    if (restoreHeightRef.current !== null) {
      el.scrollTop += el.scrollHeight - restoreHeightRef.current;
      restoreHeightRef.current = null;
    } else if (stickToBottomRef.current) {
      el.scrollTop = el.scrollHeight;
    }
    // The composer grows with staged files, which shrinks the message list
  }, [messages, pending, files.length, fileError]);

  // Mark as read only while the user can actually see the newest message
  const lastMessageId = messages.at(-1)?.id;
  const markRead = useCallback(() => {
    if (
      !lastMessageId ||
      lastMarkedRef.current === lastMessageId ||
      document.visibilityState !== 'visible' ||
      !stickToBottomRef.current
    ) {
      return;
    }
    lastMarkedRef.current = lastMessageId;
    chatApi
      .markRead(conversationId, lastMessageId)
      .then(({ unreadCount }) => setUnread(conversationId, unreadCount))
      .catch(() => {
        lastMarkedRef.current = null; // try again on the next message or focus
      });
  }, [conversationId, lastMessageId, setUnread]);

  useEffect(() => {
    markRead();
    document.addEventListener('visibilitychange', markRead);
    return () => document.removeEventListener('visibilitychange', markRead);
  }, [markRead]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (el) {
      stickToBottomRef.current =
        el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
      markRead();
    }
  };

  const loadOlder = async () => {
    if (isLoadingOlder || messages.length === 0) {
      return;
    }
    setIsLoadingOlder(true);
    try {
      const page = await chatApi.listMessages(conversationId, messages[0].id);
      restoreHeightRef.current = scrollRef.current?.scrollHeight ?? null;
      setMessages((prev) => mergeMessages(prev, page.items));
      setHasMore(page.hasMore);
    } catch (err) {
      setError(errorText(err, 'Unable to load older messages.'));
    } finally {
      setIsLoadingOlder(false);
    }
  };

  const deliver = async (item: PendingMessage) => {
    let files = item.files;
    setPending((prev) => [
      ...prev.filter((p) => p.clientId !== item.clientId),
      { ...item, failed: false, error: undefined },
    ]);
    try {
      for (const { id, file, uploaded } of item.files) {
        if (uploaded) {
          continue;
        }
        const meta = {
          fileName: file.name,
          mimeType: file.type,
          size: file.size,
        };
        const { uploadUrl, storageKey } = await chatApi.presignAttachment(
          conversationId,
          meta,
        );
        await uploadFileToPresignedUrl(uploadUrl, file);
        files = files.map((f) =>
          f.id === id ? { ...f, uploaded: { ...meta, storageKey } } : f,
        );
      }
      const message = await chatApi.sendMessage(conversationId, {
        content: item.content,
        clientId: item.clientId,
        mentionedUserIds: item.mentionedUserIds,
        attachments: files.flatMap((f) => (f.uploaded ? [f.uploaded] : [])),
      });
      setMessages((prev) => mergeMessages(prev, [message]));
      setPending((prev) => prev.filter((p) => p.clientId !== item.clientId));
      noteMessage(message, userId);
    } catch (err) {
      const fallback = files.some((f) => !f.uploaded)
        ? 'A file could not be uploaded.'
        : 'Not sent.';
      setPending((prev) =>
        prev.map((p) =>
          p.clientId === item.clientId
            ? { ...p, files, failed: true, error: errorText(err, fallback) }
            : p,
        ),
      );
    }
  };

  const addFiles = (incoming: File[]) => {
    const { accepted, error: problem } = checkFiles(incoming, files.length);
    setFileError(problem);
    setFiles((prev) => [
      ...prev,
      ...accepted.map((file) => ({ id: crypto.randomUUID(), file })),
    ]);
  };

  const handlePaste = (event: ClipboardEvent) => {
    const pasted = Array.from(event.clipboardData.files);
    // Office apps add a picture of copied text, where the text is what is wanted
    if (pasted.length > 0 && !event.clipboardData.types.includes('text/plain')) {
      event.preventDefault();
      addFiles(pasted);
    }
  };

  const handleDrop = (event: DragEvent) => {
    if (conversation.canSend && event.dataTransfer.files.length > 0) {
      event.preventDefault();
      addFiles(Array.from(event.dataTransfer.files));
    }
  };

  const submitDraft = () => {
    const content = draft.trim();
    if (!content && files.length === 0) {
      return;
    }
    stickToBottomRef.current = true;
    void deliver({
      clientId: crypto.randomUUID(),
      content,
      mentionedUserIds: participants
        .filter((p) => p.id !== userId && content.includes(`@${p.name}`))
        .map((p) => p.id),
      files,
      failed: false,
    });
    setDraft('');
    setFiles([]);
    setFileError(null);
    setMentionQuery(null);
  };

  const mentionMatches = useMemo(() => {
    if (mentionQuery === null || conversation.type === 'DIRECT') {
      return [];
    }
    const query = mentionQuery.toLowerCase();
    return participants
      .filter((p) => p.id !== userId && p.name.toLowerCase().includes(query))
      .slice(0, 6);
  }, [mentionQuery, participants, userId, conversation.type]);

  const handleDraftChange = (value: string, caret: number) => {
    setDraft(value);
    const match = /(?:^|\s)@([^\s@]*)$/.exec(value.slice(0, caret));
    setMentionQuery(match ? match[1] : null);
    setMentionIndex(0);
  };

  const insertMention = (person: UserSummary) => {
    const input = inputRef.current;
    const caret = input?.selectionStart ?? draft.length;
    const before = draft
      .slice(0, caret)
      .replace(/@[^\s@]*$/, () => `@${person.name} `);
    setDraft(before + draft.slice(caret));
    setMentionQuery(null);
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(before.length, before.length);
    });
  };

  const handleDraftKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (mentionMatches.length > 0) {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setMentionIndex(
          (i) => (i + step + mentionMatches.length) % mentionMatches.length,
        );
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        event.preventDefault();
        insertMention(mentionMatches[mentionIndex] ?? mentionMatches[0]);
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        setMentionQuery(null);
        return;
      }
    }
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      submitDraft();
    }
  };

  const saveEdit = async (event: FormEvent) => {
    event.preventDefault();
    const original = messages.find((m) => m.id === editing?.id);
    if (!editing || (!editing.text.trim() && !original?.attachments.length)) {
      return;
    }
    try {
      const updated = await chatApi.updateMessage(
        editing.id,
        editing.text.trim(),
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === updated.id ? updated : m)),
      );
      setEditing(null);
    } catch (err) {
      setError(errorText(err, 'Unable to edit the message.'));
    }
  };

  const confirmDelete = async () => {
    if (!toDelete) {
      return;
    }
    const updated = await chatApi.deleteMessage(toDelete.id);
    setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
    setToDelete(null);
  };

  const subtitle =
    conversation.type === 'DIRECT'
      ? conversation.otherUser?.email
      : `${conversation.type === 'GROUP' ? `${conversation.project?.name} · ` : ''}${participants.length} ${participants.length === 1 ? 'member' : 'members'}`;

  return (
    <section
      aria-label={`Chat: ${conversation.title}`}
      onDragOver={(e) => {
        if (conversation.canSend && e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={handleDrop}
      className="flex h-full min-h-0 flex-1 flex-col"
    >
      <header className="flex items-center gap-3 border-b border-slate-200 px-4 py-2 dark:border-zinc-800">
        {headerStart}
        <div className="min-w-0">
          <h2 className="truncate text-sm font-semibold text-slate-900 dark:text-zinc-50">
            {conversation.type === 'DIRECT' ? '' : '# '}
            {conversation.title}
          </h2>
          <p className="truncate text-xs text-slate-600 dark:text-zinc-400">
            {subtitle}
          </p>
        </div>
      </header>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2 border-b border-red-300 bg-red-50 px-4 py-2 text-sm text-red-800 dark:border-red-800/70 dark:bg-red-950/60 dark:text-red-200"
        >
          <ErrorIcon />
          <span>{error}</span>
        </div>
      ) : null}

      <div
        ref={scrollRef}
        onScroll={handleScroll}
        tabIndex={0}
        role="log"
        aria-label="Messages"
        className="min-h-0 flex-1 overflow-y-auto px-4 py-4 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600"
      >
        {isLoading ? (
          <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-zinc-400">
            <SpinnerIcon className="h-4 w-4" /> Loading messages...
          </p>
        ) : null}

        {hasMore ? (
          <div className="mb-4 text-center">
            <button
              type="button"
              onClick={() => void loadOlder()}
              disabled={isLoadingOlder}
              className="min-h-9 cursor-pointer rounded-lg border border-slate-300 px-3 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {isLoadingOlder ? 'Loading...' : 'Load older messages'}
            </button>
          </div>
        ) : null}

        {!isLoading && !error && messages.length + pending.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-600 dark:text-zinc-400">
            No messages yet.
            {conversation.canSend ? ' Say hello!' : ''}
          </p>
        ) : null}

        {messages.map((message, index) => {
          const previous = messages[index - 1];
          const sentAt = new Date(message.createdAt);
          const isNewDay =
            !previous ||
            new Date(previous.createdAt).toDateString() !==
              sentAt.toDateString();
          const isGrouped =
            !isNewDay &&
            previous.author.id === message.author.id &&
            sentAt.getTime() - new Date(previous.createdAt).getTime() <
              GROUP_WINDOW_MS;
          const isOwn = message.author.id === userId;
          const canEdit = isOwn && conversation.canSend;
          const canDelete = isOwn || conversation.canModerate;

          return (
            <Fragment key={message.id}>
              {isNewDay ? (
                <div className="my-4 flex items-center gap-3 text-[11px] font-medium text-slate-500 dark:text-zinc-400">
                  <span className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
                  {DAY_FORMAT.format(sentAt)}
                  <span className="h-px flex-1 bg-slate-200 dark:bg-zinc-800" />
                </div>
              ) : null}

              <article
                className={`group relative flex gap-3 rounded-lg px-2 py-1 hover:bg-slate-50 dark:hover:bg-zinc-800/40 ${isGrouped ? '' : 'mt-2'}`}
              >
                <div className="w-8 shrink-0">
                  {isGrouped ? null : (
                    <Avatar user={message.author} size="md" />
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  {isGrouped ? (
                    <span className="sr-only">{message.author.name}: </span>
                  ) : (
                    <p className="flex items-baseline gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                        {message.author.name}
                      </span>
                      <time
                        dateTime={message.createdAt}
                        className="text-[11px] text-slate-500 dark:text-zinc-400"
                      >
                        {TIME_FORMAT.format(sentAt)}
                      </time>
                    </p>
                  )}

                  {editing?.id === message.id ? (
                    <form onSubmit={saveEdit} className="mt-1 space-y-2">
                      <textarea
                        aria-label="Edit message"
                        autoFocus
                        rows={2}
                        maxLength={MAX_MESSAGE_LENGTH}
                        value={editing.text}
                        onChange={(e) =>
                          setEditing({ id: message.id, text: e.target.value })
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Escape') {
                            setEditing(null);
                          }
                        }}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
                      />
                      <div className="flex gap-2 text-xs font-medium">
                        <button
                          type="submit"
                          className="min-h-8 cursor-pointer rounded-lg bg-indigo-600 px-3 text-white hover:bg-indigo-700"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(null)}
                          className="min-h-8 cursor-pointer rounded-lg px-3 text-slate-700 hover:bg-slate-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : message.deletedAt ? (
                    <p className="text-sm text-slate-500 italic dark:text-zinc-400">
                      Message deleted
                    </p>
                  ) : (
                    <>
                      {message.content || message.editedAt ? (
                        <p className="text-sm leading-relaxed break-words whitespace-pre-wrap text-slate-800 dark:text-zinc-200">
                          {renderContent(message.content, participants)}
                          {message.editedAt ? (
                            <span className="ml-1.5 text-[11px] text-slate-500 dark:text-zinc-400">
                              (edited)
                            </span>
                          ) : null}
                        </p>
                      ) : null}
                      {message.attachments.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap items-start gap-2">
                          {message.attachments.map((attachment) => (
                            <MessageFile
                              key={attachment.id}
                              attachment={attachment}
                            />
                          ))}
                        </div>
                      ) : null}
                    </>
                  )}
                </div>

                {!message.deletedAt &&
                editing?.id !== message.id &&
                (canEdit || canDelete) ? (
                  <div className="absolute -top-2 right-2 flex gap-1 rounded-lg border border-slate-200 bg-white px-1 opacity-0 shadow-xs group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100 dark:border-zinc-700 dark:bg-zinc-900">
                    {canEdit ? (
                      <button
                        type="button"
                        onClick={() =>
                          setEditing({ id: message.id, text: message.content })
                        }
                        className="min-h-7 cursor-pointer px-1.5 text-[11px] font-medium text-slate-700 hover:text-indigo-700 dark:text-zinc-300 dark:hover:text-indigo-300"
                      >
                        Edit
                      </button>
                    ) : null}
                    {canDelete ? (
                      <button
                        type="button"
                        onClick={() => setToDelete(message)}
                        className="min-h-7 cursor-pointer px-1.5 text-[11px] font-medium text-red-700 hover:text-red-800 dark:text-red-400 dark:hover:text-red-300"
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </article>
            </Fragment>
          );
        })}

        {pending.map((item) => (
          <div key={item.clientId} className="mt-1 flex gap-3 px-2 py-1">
            <div className="w-8 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm break-words whitespace-pre-wrap text-slate-500 dark:text-zinc-400">
                {item.content}
              </p>
              {item.files.map(({ id, file }) => (
                <p
                  key={id}
                  className="truncate text-xs text-slate-600 dark:text-zinc-400"
                >
                  <Icon name="file" className="mr-1 inline h-3.5 w-3.5" />
                  {file.name}
                </p>
              ))}
              {item.failed ? (
                <p
                  role="alert"
                  className="mt-0.5 text-xs text-red-700 dark:text-red-300"
                >
                  {item.error}{' '}
                  <button
                    type="button"
                    onClick={() => void deliver(item)}
                    className="cursor-pointer font-semibold underline"
                  >
                    Retry
                  </button>
                </p>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                  {item.files.some((f) => !f.uploaded)
                    ? 'Uploading...'
                    : 'Sending...'}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>

      {conversation.canSend ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitDraft();
          }}
          className="relative border-t border-slate-200 p-3 dark:border-zinc-800"
        >
          {mentionMatches.length > 0 ? (
            <ul
              id={mentionListId}
              role="listbox"
              aria-label="Mention a teammate"
              className="absolute bottom-full left-3 z-10 mb-1 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-zinc-700 dark:bg-zinc-900"
            >
              {mentionMatches.map((person, index) => (
                <li
                  key={person.id}
                  id={`${mentionListId}-${person.id}`}
                  role="option"
                  aria-selected={index === mentionIndex}
                  onPointerDown={(e) => {
                    e.preventDefault();
                    insertMention(person);
                  }}
                  className={`cursor-pointer px-3 py-2 text-sm text-slate-900 dark:text-zinc-100 ${index === mentionIndex ? 'bg-indigo-50 dark:bg-indigo-950/60' : ''}`}
                >
                  {person.name}
                </li>
              ))}
            </ul>
          ) : null}

          {fileError ? (
            <p
              role="alert"
              className="mb-2 text-xs text-red-700 dark:text-red-300"
            >
              {fileError}
            </p>
          ) : null}
          {files.length > 0 ? (
            <ul aria-label="Files to send" className="mb-2 flex flex-wrap gap-2">
              {files.map(({ id, file }) => (
                <li
                  key={id}
                  className="flex max-w-full items-center gap-2 rounded-xl border border-slate-300 px-2.5 py-1 text-xs text-slate-800 dark:border-zinc-700 dark:text-zinc-200"
                >
                  <span className="max-w-40 truncate font-medium">
                    {file.name}
                  </span>
                  <span className="shrink-0 text-slate-600 dark:text-zinc-400">
                    {formatFileSize(file.size)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() =>
                      setFiles((prev) => prev.filter((f) => f.id !== id))
                    }
                    className="min-h-7 min-w-7 cursor-pointer rounded-md text-slate-700 hover:bg-slate-200 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    ×
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={FILE_ACCEPT}
            aria-hidden="true"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              addFiles(Array.from(e.target.files ?? []));
              e.target.value = '';
            }}
          />

          <div className="flex items-end gap-1 rounded-xl border border-slate-300 bg-white p-1 focus-within:border-indigo-600 focus-within:outline-1 focus-within:outline-indigo-600 dark:border-zinc-700 dark:bg-zinc-900 dark:focus-within:border-indigo-400 dark:focus-within:outline-indigo-400">
            <button
              type="button"
              aria-label="Attach files"
              title="Attach files (or paste, or drop them here)"
              disabled={files.length >= MAX_ATTACHMENTS}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-9 w-9 pointer-coarse:h-11 pointer-coarse:w-11 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 dark:text-zinc-400 dark:hover:bg-zinc-800"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-5 w-5"
              >
                <path
                  fillRule="evenodd"
                  clipRule="evenodd"
                  d="M15.621 4.379a3 3 0 0 0-4.242 0l-7 7a3 3 0 0 0 4.241 4.243h.001l.497-.5a.75.75 0 0 1 1.064 1.057l-.498.501-.002.002a4.5 4.5 0 0 1-6.364-6.364l7-7a4.5 4.5 0 0 1 6.368 6.36l-3.455 3.553A2.625 2.625 0 1 1 9.52 9.52l3.45-3.451a.75.75 0 1 1 1.061 1.06l-3.45 3.451a1.125 1.125 0 0 0 1.587 1.595l3.454-3.553a3 3 0 0 0 0-4.242Z"
                />
              </svg>
            </button>
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={MAX_MESSAGE_LENGTH}
              aria-label={`Message ${conversation.title}`}
              aria-controls={
                mentionMatches.length > 0 ? mentionListId : undefined
              }
              aria-activedescendant={
                mentionMatches[mentionIndex]
                  ? `${mentionListId}-${mentionMatches[mentionIndex].id}`
                  : undefined
              }
              placeholder={
                conversation.type === 'DIRECT'
                  ? `Message ${conversation.title}`
                  : `Message #${conversation.title}, @ to mention`
              }
              onChange={(e) =>
                handleDraftChange(e.target.value, e.target.selectionStart)
              }
              onKeyDown={handleDraftKeyDown}
              onPaste={handlePaste}
              onBlur={() => setMentionQuery(null)}
              className="field-sizing-content max-h-40 min-h-9 min-w-0 flex-1 resize-none bg-transparent px-1.5 py-2 text-sm text-slate-900 placeholder:text-slate-500 focus-visible:outline-none pointer-coarse:min-h-11 dark:text-zinc-50 dark:placeholder:text-zinc-400"
            />
            <button
              type="submit"
              aria-label="Send"
              title="Send (Enter)"
              disabled={!draft.trim() && files.length === 0}
              className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-indigo-600 text-white transition-colors hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:bg-transparent disabled:text-slate-400 pointer-coarse:h-11 pointer-coarse:w-11 dark:disabled:text-zinc-600"
            >
              <Icon name="send" className="h-[18px] w-[18px]" />
            </button>
          </div>
        </form>
      ) : (
        <p className="border-t border-slate-200 px-4 py-3 text-sm text-slate-600 dark:border-zinc-800 dark:text-zinc-400">
          {conversation.type === 'DIRECT'
            ? 'You no longer share a project, so you can read this conversation but not reply.'
            : 'Viewers can read this channel but not send messages.'}
        </p>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title="Delete message"
        description="This removes the message and its files for everyone."
        confirmLabel="Delete message"
        onConfirm={confirmDelete}
        onClose={() => setToDelete(null)}
      />
    </section>
  );
}
