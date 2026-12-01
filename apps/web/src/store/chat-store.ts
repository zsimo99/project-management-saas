'use client';

import { create } from 'zustand';
import { chatApi } from '@/lib/api';
import type { ChatMessage, Conversation, UserStreamEvent } from '@/lib/types';

interface ChatState {
  ownerId: string | null;
  conversations: Conversation[];
  hasLoaded: boolean;
  error: string | null;
  /** Resolves with the fetched list, even if a newer load already replaced it. */
  load: (userId: string) => Promise<Conversation[]>;
  upsert: (conversation: Conversation) => void;
  noteMessage: (message: ChatMessage, userId: string) => void;
  setUnread: (conversationId: string, unreadCount: number) => void;
  applyEvent: (event: UserStreamEvent, userId: string) => void;
}

let loadSequence = 0;

export const useChatStore = create<ChatState>((set, get) => ({
  ownerId: null,
  conversations: [],
  hasLoaded: false,
  error: null,

  load: async (userId) => {
    const sequence = ++loadSequence;
    if (get().ownerId !== userId) {
      set({ ownerId: userId, conversations: [], hasLoaded: false, error: null });
    }
    try {
      const conversations = await chatApi.listConversations();
      if (sequence === loadSequence) {
        set((state) => ({
          // Keep a direct conversation that was opened but has no message yet
          conversations: [
            ...conversations,
            ...state.conversations.filter(
              (c) =>
                c.type === 'DIRECT' &&
                !c.lastMessage &&
                !conversations.some((fresh) => fresh.id === c.id),
            ),
          ],
          hasLoaded: true,
          error: null,
        }));
      }
      return conversations;
    } catch (err) {
      if (sequence === loadSequence) {
        set({
          hasLoaded: true,
          error: err instanceof Error ? err.message : 'Unable to load chats.',
        });
      }
      return [];
    }
  },

  upsert: (conversation) =>
    set((state) => ({
      conversations: [
        ...state.conversations.filter((c) => c.id !== conversation.id),
        conversation,
      ],
    })),

  noteMessage: (message, userId) => {
    const known = get().conversations.find(
      (c) => c.id === message.conversationId,
    );
    if (!known) {
      void get().load(userId); // a new direct message, group or project
      return;
    }
    if (known.lastMessage?.id === message.id) {
      return;
    }
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === message.conversationId
          ? {
              ...c,
              lastMessage: message,
              unreadCount:
                message.author.id === userId
                  ? c.unreadCount
                  : c.unreadCount + 1,
            }
          : c,
      ),
    }));
  },

  setUnread: (conversationId, unreadCount) =>
    set((state) => ({
      conversations: state.conversations.map((c) =>
        c.id === conversationId ? { ...c, unreadCount } : c,
      ),
    })),

  applyEvent: (event, userId) => {
    if (event.type === 'chat.message.created') {
      get().noteMessage(event.message, userId);
    } else if (event.type === 'chat.inbox.changed') {
      void get().load(userId);
    } else if (event.type === 'chat.read') {
      get().setUnread(event.conversationId, event.unreadCount);
    } else if (event.type === 'chat.message.updated') {
      const { message } = event;
      set((state) => ({
        conversations: state.conversations.map((c) =>
          c.lastMessage?.id === message.id
            ? { ...c, lastMessage: message }
            : c,
        ),
      }));
      if (message.deletedAt) {
        void get().load(userId); // an unread message may be gone
      }
    }
  },
}));
