'use client';

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApiError, chatApi, groupsApi, projectsApi } from '@/lib/api';
import { hasProjectPermission } from '@/lib/permissions';
import type {
  Conversation,
  Project,
  ProjectMember,
  UserSummary,
} from '@/lib/types';
import { getAvatarToneClass, getInitials } from '@/lib/ui-helpers';
import { useAuthStore } from '@/store/auth-store';
import { useChatStore } from '@/store/chat-store';
import { ConversationView } from '@/components/conversation-view';
import { ModalDialog } from '@/components/modal-dialog';
import { RequireAuth } from '@/components/require-auth';
import { SpinnerIcon } from '@/components/ui-icons';

function preview(conversation: Conversation, userId: string): string {
  const last = conversation.lastMessage;
  if (!last) {
    return 'No messages yet';
  }
  const who = last.author.id === userId ? 'You' : last.author.name;
  if (last.deletedAt) {
    return 'Message deleted';
  }
  const files = last.attachments.map((a) => a.fileName).join(', ');
  return `${who}: ${last.content || `📎 ${files}`}`;
}

function ConversationRow({
  conversation,
  userId,
  isActive,
  onSelect,
}: {
  conversation: Conversation;
  userId: string;
  isActive: boolean;
  onSelect: (id: string) => void;
}) {
  const { unreadCount, otherUser } = conversation;
  return (
    <li>
      <button
        type="button"
        aria-current={isActive ? 'true' : undefined}
        onClick={() => onSelect(conversation.id)}
        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 text-left focus-visible:outline-2 focus-visible:outline-indigo-600 ${
          isActive
            ? 'bg-indigo-50 dark:bg-indigo-950/50'
            : 'hover:bg-slate-100 dark:hover:bg-zinc-800/60'
        }`}
      >
        <span
          aria-hidden="true"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
            otherUser
              ? getAvatarToneClass(otherUser.id)
              : 'bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-200'
          }`}
        >
          {otherUser ? getInitials(otherUser.name, otherUser.email) : '#'}
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block truncate text-sm text-slate-900 dark:text-zinc-100 ${unreadCount > 0 ? 'font-semibold' : 'font-medium'}`}
          >
            {conversation.type === 'PROJECT' ? 'General' : conversation.title}
          </span>
          <span className="block truncate text-xs text-slate-600 dark:text-zinc-400">
            {preview(conversation, userId)}
          </span>
        </span>
        {unreadCount > 0 ? (
          <span className="min-w-5 rounded-full bg-indigo-600 px-1.5 text-center text-[11px] leading-5 font-bold text-white tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
            <span className="sr-only"> unread</span>
          </span>
        ) : null}
      </button>
    </li>
  );
}

function DirectPicker({
  onOpened,
}: {
  onOpened: (conversation: Conversation) => void;
}) {
  const [contacts, setContacts] = useState<UserSummary[] | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    chatApi
      .listContacts(controller.signal)
      .then(setContacts)
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError ? err.message : 'Unable to load teammates.',
          );
        }
      });
    return () => controller.abort();
  }, []);

  const start = async (person: UserSummary) => {
    try {
      onOpened(await chatApi.openDirect(person.id));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to start the chat.',
      );
    }
  };

  const search = query.trim().toLowerCase();
  const matches = (contacts ?? []).filter(
    (c) =>
      c.name.toLowerCase().includes(search) ||
      c.email.toLowerCase().includes(search),
  );

  return (
    <div className="space-y-3">
        <input
          type="search"
          aria-label="Search teammates"
          placeholder="Search teammates"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50"
        />
        {error ? (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300">
            {error}
          </p>
        ) : contacts === null ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Loading teammates...
          </p>
        ) : matches.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            {contacts.length === 0
              ? 'You can message anyone who shares a project with you.'
              : 'No teammates match your search.'}
          </p>
        ) : null}
        <ul className="max-h-72 overflow-y-auto">
          {matches.map((person) => (
            <li key={person.id}>
              <button
                type="button"
                onClick={() => void start(person)}
                className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-600 dark:hover:bg-zinc-800"
              >
                <span
                  aria-hidden="true"
                  className={`flex h-8 w-8 items-center justify-center rounded-full text-xs font-semibold ${getAvatarToneClass(person.id)}`}
                >
                  {getInitials(person.name, person.email)}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                    {person.name}
                  </span>
                  <span className="block truncate text-xs text-slate-600 dark:text-zinc-400">
                    {person.email}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
    </div>
  );
}

function GroupForm({
  currentUser,
  onCreated,
}: {
  currentUser: UserSummary;
  onCreated: (groupId: string) => Promise<void>;
}) {
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [projectId, setProjectId] = useState('');
  const [loaded, setLoaded] = useState<{
    projectId: string;
    members: ProjectMember[];
  } | null>(null);
  const [name, setName] = useState('');
  const [memberIds, setMemberIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Group channels belong to a project, and need the same permission as groups
  useEffect(() => {
    const controller = new AbortController();
    projectsApi
      .list(controller.signal)
      .then((all) => {
        const allowed = all.filter((p) =>
          hasProjectPermission(p.members?.[0]?.role, 'TASK_UPDATE'),
        );
        setProjects(allowed);
        setProjectId(allowed[0]?.id ?? '');
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError ? err.message : 'Unable to load projects.',
          );
        }
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (!projectId) {
      return;
    }
    const controller = new AbortController();
    projectsApi
      .listMembers(projectId, controller.signal)
      .then((list) => setLoaded({ projectId, members: list }))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setError(
            err instanceof ApiError ? err.message : 'Unable to load members.',
          );
        }
      });
    return () => controller.abort();
  }, [projectId]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Group name cannot be empty.');
      return;
    }
    setError(null);
    setIsSaving(true);
    try {
      const group = await groupsApi.create(projectId, {
        name: trimmed,
        // The creator must be a member to see the channel
        memberIds: [currentUser.id, ...memberIds],
      });
      await onCreated(group.id);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'Unable to create the group.',
      );
      setIsSaving(false);
    }
  };

  const members = loaded?.projectId === projectId ? loaded.members : null;
  const others = (members ?? []).filter((m) => m.userId !== currentUser.id);
  const fieldClass =
    'min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-50';
  const labelClass =
    'block space-y-1.5 text-xs font-medium text-slate-800 dark:text-zinc-200';

  if (projects?.length === 0) {
    return (
      <p className="text-sm text-slate-600 dark:text-zinc-400">
        You need to be a Member, Admin or Owner of a project to create a group
        chat.
      </p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {error ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <label className={labelClass}>
        <span>Project</span>
        <select
          value={projectId}
          disabled={!projects}
          onChange={(e) => {
            setProjectId(e.target.value);
            setMemberIds([]);
          }}
          className={fieldClass}
        >
          {(projects ?? []).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>

      <label className={labelClass}>
        <span>Group name</span>
        <input
          type="text"
          maxLength={60}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder="e.g. Launch team"
          className={fieldClass}
        />
      </label>

      <fieldset className="space-y-2">
        <legend className="text-xs font-medium text-slate-800 dark:text-zinc-200">
          Members ({memberIds.length + 1}, including you)
        </legend>
        {members === null ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Loading members...
          </p>
        ) : others.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-zinc-400">
            Nobody else is in this project yet.
          </p>
        ) : (
          <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
            {others.map((member) => (
              <label
                key={member.userId}
                className="inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-full border border-slate-300 px-3 text-xs font-medium text-slate-800 has-checked:border-indigo-500 has-checked:bg-indigo-50 dark:border-zinc-700 dark:text-zinc-200 dark:has-checked:border-indigo-400 dark:has-checked:bg-indigo-950/60"
              >
                <input
                  type="checkbox"
                  checked={memberIds.includes(member.userId)}
                  onChange={(e) =>
                    setMemberIds((prev) =>
                      e.target.checked
                        ? [...prev, member.userId]
                        : prev.filter((id) => id !== member.userId),
                    )
                  }
                  className="accent-indigo-600"
                />
                {member.user.name}
              </label>
            ))}
          </div>
        )}
      </fieldset>

      <button
        type="submit"
        disabled={isSaving || !projectId || members === null || !name.trim()}
        className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-xl bg-indigo-600 px-4 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSaving ? <SpinnerIcon /> : null}
        {isSaving ? 'Creating...' : 'Create group chat'}
      </button>
    </form>
  );
}

function NewChatDialog({
  currentUser,
  onClose,
  onDirectOpened,
  onGroupCreated,
}: {
  currentUser: UserSummary;
  onClose: () => void;
  onDirectOpened: (conversation: Conversation) => void;
  onGroupCreated: (groupId: string) => Promise<void>;
}) {
  const [kind, setKind] = useState<'direct' | 'group'>('direct');

  return (
    <ModalDialog open title="New chat" onClose={onClose}>
      <div className="p-6">
      <fieldset className="mb-4 flex gap-2">
        <legend className="sr-only">Chat type</legend>
        {(
          [
            ['direct', 'Direct message'],
            ['group', 'Group chat'],
          ] as const
        ).map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center rounded-xl border border-slate-300 px-3 text-sm font-medium text-slate-800 has-checked:border-indigo-500 has-checked:bg-indigo-50 has-focus-visible:outline-2 has-focus-visible:outline-indigo-600 dark:border-zinc-700 dark:text-zinc-200 dark:has-checked:border-indigo-400 dark:has-checked:bg-indigo-950/60"
          >
            <input
              type="radio"
              name="chat-kind"
              value={value}
              checked={kind === value}
              onChange={() => setKind(value)}
              className="sr-only"
            />
            {label}
          </label>
        ))}
      </fieldset>

      {kind === 'direct' ? (
        <DirectPicker onOpened={onDirectOpened} />
      ) : (
        <GroupForm currentUser={currentUser} onCreated={onGroupCreated} />
      )}
      </div>
    </ModalDialog>
  );
}

function MessagesContent() {
  const router = useRouter();
  const selectedId = useSearchParams().get('c');
  const user = useAuthStore((s) => s.user);
  const conversations = useChatStore((s) => s.conversations);
  const hasLoaded = useChatStore((s) => s.hasLoaded);
  const error = useChatStore((s) => s.error);
  const load = useChatStore((s) => s.load);
  const upsert = useChatStore((s) => s.upsert);
  const [isNewOpen, setIsNewOpen] = useState(false);

  const userId = user?.id ?? '';
  const select = useCallback(
    (id: string | null) =>
      router.push(id ? `/messages?c=${encodeURIComponent(id)}` : '/messages'),
    [router],
  );
  const handleUnavailable = useCallback(() => {
    void load(userId);
    select(null);
  }, [load, select, userId]);

  if (!user) {
    return null;
  }

  const selected = conversations.find((c) => c.id === selectedId);
  const direct = conversations
    .filter((c) => c.type === 'DIRECT')
    .sort((a, b) =>
      (b.lastMessage?.createdAt ?? b.createdAt).localeCompare(
        a.lastMessage?.createdAt ?? a.createdAt,
      ),
    );
  const teams = [
    ...new Map(
      conversations.flatMap((c) =>
        c.project ? [[c.project.id, c.project] as const] : [],
      ),
    ).values(),
  ].sort((a, b) => a.name.localeCompare(b.name));

  const row = (conversation: Conversation) => (
    <ConversationRow
      key={conversation.id}
      conversation={conversation}
      userId={user.id}
      isActive={conversation.id === selectedId}
      onSelect={select}
    />
  );

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-4 sm:px-6">
      <h1 className="sr-only">Messages</h1>
      <div className="flex h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-6.5rem)] min-h-[26rem] overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <nav
          aria-label="Conversations"
          className={`w-full shrink-0 overflow-y-auto border-slate-200 p-3 md:block md:w-72 md:border-r dark:border-zinc-800 ${selected ? 'hidden' : ''}`}
        >
          <button
            type="button"
            onClick={() => setIsNewOpen(true)}
            className="mb-3 min-h-10 w-full cursor-pointer rounded-xl bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            + New chat
          </button>

          {!hasLoaded ? (
            <p className="flex items-center gap-2 p-2 text-sm text-slate-600 dark:text-zinc-400">
              <SpinnerIcon className="h-4 w-4" /> Loading chats...
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="p-2 text-sm text-red-700 dark:text-red-300"
            >
              {error}
            </p>
          ) : null}

          {teams.map((team) => (
            <section key={team.id} className="mb-4">
              <h2 className="truncate px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-zinc-400">
                {team.name}
              </h2>
              <ul>
                {conversations
                  .filter((c) => c.project?.id === team.id)
                  .sort((a, b) =>
                    a.type === b.type
                      ? a.title.localeCompare(b.title)
                      : a.type === 'PROJECT'
                        ? -1
                        : 1,
                  )
                  .map(row)}
              </ul>
            </section>
          ))}

          <section>
            <h2 className="px-2.5 py-1 text-xs font-semibold text-slate-600 dark:text-zinc-400">
              Direct messages
            </h2>
            <ul>{direct.map(row)}</ul>
          </section>
        </nav>

        <div
          className={`min-w-0 flex-1 md:flex ${selected ? 'flex' : 'hidden'}`}
        >
          {selected ? (
            <ConversationView
              key={selected.id}
              conversation={selected}
              currentUser={user}
              onUnavailable={handleUnavailable}
              headerStart={
                <button
                  type="button"
                  onClick={() => select(null)}
                  aria-label="Back to conversations"
                  className="min-h-9 min-w-9 cursor-pointer rounded-lg text-slate-700 hover:bg-slate-100 md:hidden dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  ←
                </button>
              }
            />
          ) : (
            <p className="m-auto text-sm text-slate-600 dark:text-zinc-400">
              Choose a conversation to start chatting.
            </p>
          )}
        </div>
      </div>

      {isNewOpen ? (
        <NewChatDialog
          currentUser={user}
          onClose={() => setIsNewOpen(false)}
          onDirectOpened={(conversation) => {
            upsert(conversation);
            setIsNewOpen(false);
            select(conversation.id);
          }}
          onGroupCreated={async (groupId) => {
            const fresh = await load(user.id);
            setIsNewOpen(false);
            const created = fresh.find((c) => c.groupId === groupId);
            if (created) {
              select(created.id);
            }
          }}
        />
      ) : null}
    </main>
  );
}

export default function MessagesPage() {
  return (
    <RequireAuth>
      <Suspense>
        <MessagesContent />
      </Suspense>
    </RequireAuth>
  );
}
