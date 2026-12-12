import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from 'firebase/auth';
import {
  ArrowDown,
  Cloud,
  Eraser,
  Loader2,
  LogIn,
  Menu,
  Mic,
  PanelLeft,
  Plus,
} from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { BrandMark } from './components/BrandMark';
import { ChatComposer } from './components/ChatComposer';
import { ChatSidebar } from './components/ChatSidebar';
import { MessageBubble } from './components/MessageBubble';
import { useVoiceInput } from './hooks/useVoiceInput';
import { auth } from './lib/firebase';
import {
  clearCloudConversationMessages,
  deleteAllCloudConversations,
  fetchCloudMessages,
  importGuestConversationsToCloud,
  persistExchangeToCloud,
  subscribeCloudConversations,
} from './services/firestoreChat';
import type { ChatMessage, Conversation, ThemeMode } from './types/chat';
import {
  createId,
  createNewConversation,
  deriveConversationTitle,
  loadActiveConversationId,
  loadConversations,
  loadTheme,
  saveActiveConversationId,
  saveConversations,
  saveTheme,
} from './utils/storage';

const STARTER_PROMPTS = [
  {
    title: 'Plan my day efficiently',
    prompt: 'Help me structure a realistic, focused schedule for a busy workday with deep-work blocks and short breaks.',
  },
  {
    title: 'Draft a clear message',
    prompt: 'Help me write a concise, polite follow-up email checking in on a project timeline without sounding pushy.',
  },
  {
    title: 'Explain a complex topic',
    prompt: 'Explain how quantum computing differs from classical computing using an everyday analogy.',
  },
  {
    title: 'Brainstorm fresh ideas',
    prompt: 'Give me 5 practical weekend hobby project ideas that combine creativity and learning something new.',
  },
];

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());

  // Guest conversations persisted in localStorage
  const [guestConversations, setGuestConversations] = useState<Conversation[]>(() => {
    const saved = loadConversations();
    return saved.length > 0 ? saved : [createNewConversation()];
  });
  const [guestActiveId, setGuestActiveId] = useState<string>(() => {
    const saved = loadConversations();
    const storedActive = loadActiveConversationId();
    if (storedActive && saved.some((c) => c.id === storedActive)) {
      return storedActive;
    }
    return saved[0]?.id ?? '';
  });

  // Firebase Auth & Cloud Firestore state (optional)
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [cloudConversations, setCloudConversations] = useState<Conversation[]>([]);
  const [cloudActiveId, setCloudActiveId] = useState<string>('');
  const [loadingCloudMessages, setLoadingCloudMessages] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [isSyncingGuestChats, setIsSyncingGuestChats] = useState(false);
  const [verificationNotice, setVerificationNotice] = useState<string | null>(null);

  const [inputText, setInputText] = useState('');
  const [usedVoiceForDraft, setUsedVoiceForDraft] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [isDesktopSidebarCollapsed, setIsDesktopSidebarCollapsed] = useState(false);
  const [confirmClearChat, setConfirmClearChat] = useState(false);
  const [showScrollButton, setShowScrollButton] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const isCloudSyncActive = Boolean(authReady && user && user.emailVerified);
  const conversations = isCloudSyncActive ? cloudConversations : guestConversations;
  const activeId = isCloudSyncActive ? cloudActiveId : guestActiveId;

  const setConversationsForMode = useCallback(
    (updater: (prev: Conversation[]) => Conversation[]) => {
      if (isCloudSyncActive) {
        setCloudConversations(updater);
      } else {
        setGuestConversations(updater);
      }
    },
    [isCloudSyncActive],
  );

  const setActiveIdForMode = useCallback(
    (id: string) => {
      if (isCloudSyncActive) {
        setCloudActiveId(id);
      } else {
        setGuestActiveId(id);
      }
    },
    [isCloudSyncActive],
  );

  // Subscribe to Firebase Auth state
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      setCloudError(null);
      if (!nextUser) {
        setCloudConversations([]);
        setCloudActiveId('');
      }
    });
    return unsubscribe;
  }, []);

  // Subscribe to Cloud Firestore conversations when signed in & verified
  const uid = user?.uid ?? null;
  const emailVerified = Boolean(user?.emailVerified);

  useEffect(() => {
    if (!authReady || !uid || !emailVerified) return;

    const initialDraft = createNewConversation();
    setCloudConversations([initialDraft]);
    setCloudActiveId(initialDraft.id);

    const unsubscribe = subscribeCloudConversations(
      uid,
      (summaries) => {
        setCloudConversations((prev) => {
          const prevMap = new Map(prev.map((c) => [c.id, c]));
          const cloudIds = new Set(summaries.map((s) => s.id));

          const merged: Conversation[] = summaries.map((sum) => {
            const existing = prevMap.get(sum.id);
            const hasMoreInCloud = existing && sum.messageCount > existing.messages.length;
            return {
              id: sum.id,
              title: sum.title,
              createdAt: sum.createdAt,
              updatedAt: sum.updatedAt,
              messageCount: sum.messageCount,
              messages: existing?.messages ?? [],
              messagesLoaded: existing ? existing.messagesLoaded && !hasMoreInCloud : false,
            };
          });

          // Preserve local empty drafts so "New chat" isn't wiped on snapshot
          const localDrafts = prev.filter(
            (c) => !cloudIds.has(c.id) && c.messages.length === 0,
          );
          if (merged.length === 0 && localDrafts.length === 0) {
            return [createNewConversation()];
          }
          return [...localDrafts, ...merged];
        });
      },
      (err) => {
        setCloudError(
          err.message.includes('Missing or insufficient permissions')
            ? 'Unable to access cloud sync for this account.'
            : 'Unable to sync chat history right now.',
        );
      },
    );

    return unsubscribe;
  }, [authReady, uid, emailVerified]);

  const activeConversation = useMemo(() => {
    const found = conversations.find((c) => c.id === activeId);
    return found ?? conversations[0];
  }, [conversations, activeId]);

  useEffect(() => {
    if (activeConversation && activeConversation.id !== activeId) {
      setActiveIdForMode(activeConversation.id);
    }
  }, [activeConversation, activeId, setActiveIdForMode]);

  // Lazy-load messages for selected cloud conversation
  useEffect(() => {
    if (
      !isCloudSyncActive ||
      !uid ||
      !activeConversation ||
      activeConversation.messagesLoaded ||
      (activeConversation.messageCount ?? 0) === 0
    ) {
      return;
    }

    let cancelled = false;
    setLoadingCloudMessages(true);
    fetchCloudMessages(uid, activeConversation.id)
      .then((msgs) => {
        if (cancelled) return;
        setCloudConversations((prev) =>
          prev.map((c) =>
            c.id === activeConversation.id
              ? { ...c, messages: msgs, messagesLoaded: true }
              : c,
          ),
        );
      })
      .catch(() => {
        if (!cancelled) {
          setCloudError('Could not load messages for this conversation.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingCloudMessages(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [
    isCloudSyncActive,
    uid,
    activeConversation?.id,
    activeConversation?.messagesLoaded,
    activeConversation?.messageCount,
  ]);

  // Apply light/dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    saveTheme(theme);
  }, [theme]);

  // Persist guest conversations to localStorage
  useEffect(() => {
    saveConversations(guestConversations);
  }, [guestConversations]);

  useEffect(() => {
    if (guestActiveId) {
      saveActiveConversationId(guestActiveId);
    }
  }, [guestActiveId]);

  const guestSyncCount = useMemo(
    () => guestConversations.filter((c) => c.messages.some((m) => !m.isError && m.text.trim())).length,
    [guestConversations],
  );

  // Voice input hook appends recognized speech directly into the composer
  const handleFinalTranscript = useCallback((transcript: string) => {
    setInputText((prev) => {
      const trimmedPrev = prev.trimEnd();
      return trimmedPrev ? `${trimmedPrev} ${transcript}` : transcript;
    });
    setUsedVoiceForDraft(true);
  }, []);

  const voice = useVoiceInput({ onFinalTranscript: handleFinalTranscript });

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    messagesEndRef.current?.scrollIntoView({ behavior, block: 'end' });
  }, []);

  const handleScroll = useCallback(() => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollButton(distanceFromBottom > 180);
  }, []);

  useEffect(() => {
    if (!showScrollButton) {
      scrollToBottom(isStreaming ? 'auto' : 'smooth');
    }
  }, [activeConversation?.messages, isStreaming, showScrollButton, scrollToBottom]);

  const handleStopStreaming = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsStreaming(false);
  }, []);

  const sendMessage = useCallback(
    async (overrideText?: string) => {
      const textToSend = (overrideText ?? inputText).trim();
      if (!textToSend || isStreaming || !activeConversation) return;

      if (voice.isListening) {
        voice.stopVoiceInput();
      }

      const targetConvId = activeConversation.id;
      const now = Date.now();
      const inputMode = !overrideText && usedVoiceForDraft ? 'voice' : 'text';
      const userMessage: ChatMessage = {
        id: createId('msg'),
        role: 'user',
        text: textToSend,
        createdAt: now,
        inputMode,
      };

      const assistantPlaceholderId = createId('msg');
      const assistantPlaceholder: ChatMessage = {
        id: assistantPlaceholderId,
        role: 'assistant',
        text: '',
        createdAt: now + 1,
      };

      const priorMessages = activeConversation.messages.filter((m) => !m.isError);
      const isNewConversation = priorMessages.length === 0 && (activeConversation.messageCount ?? 0) === 0;
      const derivedTitle = isNewConversation
        ? deriveConversationTitle(textToSend)
        : activeConversation.title;

      const updatedHistoryForApi = [...priorMessages, userMessage].map((m) => ({
        role: m.role,
        text: m.text,
      }));

      setConversationsForMode((prev) =>
        prev.map((conv) => {
          if (conv.id !== targetConvId) return conv;
          return {
            ...conv,
            title: derivedTitle,
            updatedAt: now,
            messagesLoaded: true,
            messageCount: priorMessages.length + 2,
            messages: [...conv.messages, userMessage, assistantPlaceholder],
          };
        }),
      );

      if (!overrideText) {
        setInputText('');
      }
      setUsedVoiceForDraft(false);
      setConfirmClearChat(false);
      setShowScrollButton(false);
      setIsStreaming(true);

      const controller = new AbortController();
      abortControllerRef.current = controller;

      let finalAssistantText = '';
      let assistantErrored = false;

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ messages: updatedHistoryForApi }),
          signal: controller.signal,
        });

        if (!response.ok) {
          let errMsg = 'Unable to reach Aryan AI right now.';
          try {
            const errBody = (await response.json()) as { error?: string };
            if (errBody?.error) errMsg = errBody.error;
          } catch {
            // ignore JSON parse failure
          }
          throw new Error(errMsg);
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error('Streaming response is unavailable.');
        }

        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { value, done } = await reader.read();
          if (done) break;

          buffer += decoder.decode(value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';

          for (const line of lines) {
            const trimmed = line.trim();
            if (!trimmed.startsWith('data:')) continue;
            const payloadStr = trimmed.slice(5).trim();
            if (!payloadStr) continue;

            try {
              const payload = JSON.parse(payloadStr) as {
                text?: string;
                done?: boolean;
                error?: string;
              };
              if (payload.error) {
                throw new Error(payload.error);
              }
              if (payload.text) {
                finalAssistantText += payload.text;
                const snapshot = finalAssistantText;
                setConversationsForMode((prev) =>
                  prev.map((conv) => {
                    if (conv.id !== targetConvId) return conv;
                    return {
                      ...conv,
                      updatedAt: Date.now(),
                      messages: conv.messages.map((m) =>
                        m.id === assistantPlaceholderId ? { ...m, text: snapshot } : m,
                      ),
                    };
                  }),
                );
              }
            } catch (parseErr) {
              if (parseErr instanceof Error && parseErr.message !== 'Unexpected end of JSON input') {
                throw parseErr;
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          if (!finalAssistantText.trim()) {
            setConversationsForMode((prev) =>
              prev.map((conv) => {
                if (conv.id !== targetConvId) return conv;
                return {
                  ...conv,
                  messageCount: priorMessages.length + 1,
                  messages: conv.messages.filter(
                    (m) => !(m.id === assistantPlaceholderId && m.text.trim() === ''),
                  ),
                };
              }),
            );
          }
        } else {
          assistantErrored = true;
          const errMessage =
            err instanceof Error ? err.message : 'Something went wrong while generating a reply.';
          setConversationsForMode((prev) =>
            prev.map((conv) => {
              if (conv.id !== targetConvId) return conv;
              return {
                ...conv,
                messageCount: priorMessages.length + 1,
                messages: conv.messages.map((m) =>
                  m.id === assistantPlaceholderId
                    ? { ...m, text: errMessage, isError: true }
                    : m,
                ),
              };
            }),
          );
        }
      } finally {
        abortControllerRef.current = null;
        setIsStreaming(false);

        // Persist completed exchange to Cloud Firestore once (never during streaming chunks)
        if (isCloudSyncActive && uid) {
          const messagesToSave: ChatMessage[] = [userMessage];
          if (!assistantErrored && finalAssistantText.trim()) {
            messagesToSave.push({
              ...assistantPlaceholder,
              text: finalAssistantText,
            });
          }
          try {
            await persistExchangeToCloud({
              uid,
              conversationId: targetConvId,
              title: derivedTitle,
              isNewConversation,
              totalMessageCount: priorMessages.length + messagesToSave.length,
              newMessages: messagesToSave,
              baseOrder: now,
            });
          } catch {
            setCloudError('Saved locally in this tab, but cloud sync could not complete.');
          }
        }
      }
    },
    [
      activeConversation,
      inputText,
      isCloudSyncActive,
      isStreaming,
      setConversationsForMode,
      uid,
      usedVoiceForDraft,
      voice,
    ],
  );

  const handleNewChat = useCallback(() => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setConfirmClearChat(false);
    if (
      activeConversation &&
      activeConversation.messages.length === 0 &&
      (activeConversation.messageCount ?? 0) === 0
    ) {
      return;
    }
    const existingEmpty = conversations.find(
      (c) => c.messages.length === 0 && (c.messageCount ?? 0) === 0,
    );
    if (existingEmpty) {
      setActiveIdForMode(existingEmpty.id);
      return;
    }
    const fresh = createNewConversation();
    setConversationsForMode((prev) => [fresh, ...prev]);
    setActiveIdForMode(fresh.id);
  }, [
    activeConversation,
    conversations,
    handleStopStreaming,
    isStreaming,
    setActiveIdForMode,
    setConversationsForMode,
  ]);

  const handleSelectConversation = useCallback(
    (id: string) => {
      if (isStreaming) {
        handleStopStreaming();
      }
      setConfirmClearChat(false);
      setActiveIdForMode(id);
    },
    [handleStopStreaming, isStreaming, setActiveIdForMode],
  );

  const handleClearCurrentChat = useCallback(async () => {
    if (!activeConversation) return;
    if (isStreaming) {
      handleStopStreaming();
    }
    const targetId = activeConversation.id;
    const now = Date.now();
    setConfirmClearChat(false);

    if (isCloudSyncActive && uid) {
      const fresh = createNewConversation();
      setCloudConversations((prev) => [fresh, ...prev.filter((c) => c.id !== targetId)]);
      setCloudActiveId(fresh.id);
      try {
        await clearCloudConversationMessages(uid, targetId);
      } catch {
        setCloudError('Could not clear cloud conversation.');
      }
      return;
    }

    setGuestConversations((prev) =>
      prev.map((conv) =>
        conv.id === targetId
          ? {
              ...conv,
              title: 'New conversation',
              updatedAt: now,
              messageCount: 0,
              messages: [],
            }
          : conv,
      ),
    );
  }, [activeConversation, handleStopStreaming, isCloudSyncActive, isStreaming, uid]);

  const handleDeleteConversation = useCallback(
    async (id: string) => {
      if (isStreaming && id === activeConversation?.id) {
        handleStopStreaming();
      }

      if (isCloudSyncActive && uid) {
        setCloudConversations((prev) => {
          const remaining = prev.filter((c) => c.id !== id);
          if (remaining.length === 0) {
            const fresh = createNewConversation();
            setCloudActiveId(fresh.id);
            return [fresh];
          }
          if (id === cloudActiveId) {
            setCloudActiveId(remaining[0].id);
          }
          return remaining;
        });
        try {
          await clearCloudConversationMessages(uid, id);
        } catch {
          setCloudError('Could not delete conversation from cloud.');
        }
        return;
      }

      setGuestConversations((prev) => {
        const remaining = prev.filter((c) => c.id !== id);
        if (remaining.length === 0) {
          const fresh = createNewConversation();
          setGuestActiveId(fresh.id);
          return [fresh];
        }
        if (id === guestActiveId) {
          setGuestActiveId(remaining[0].id);
        }
        return remaining;
      });
    },
    [
      activeConversation?.id,
      cloudActiveId,
      guestActiveId,
      handleStopStreaming,
      isCloudSyncActive,
      isStreaming,
      uid,
    ],
  );

  const handleClearAllHistory = useCallback(async () => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setConfirmClearChat(false);

    if (isCloudSyncActive && uid) {
      const idsToDelete = cloudConversations
        .filter((c) => (c.messageCount ?? c.messages.length) > 0)
        .map((c) => c.id);
      const fresh = createNewConversation();
      setCloudConversations([fresh]);
      setCloudActiveId(fresh.id);
      try {
        await deleteAllCloudConversations(uid, idsToDelete);
      } catch {
        setCloudError('Could not delete all cloud conversations.');
      }
      return;
    }

    const fresh = createNewConversation();
    setGuestConversations([fresh]);
    setGuestActiveId(fresh.id);
  }, [cloudConversations, handleStopStreaming, isCloudSyncActive, isStreaming, uid]);

  const handleImportGuestChats = useCallback(async () => {
    if (!isCloudSyncActive || !uid || isSyncingGuestChats) return;
    setIsSyncingGuestChats(true);
    setCloudError(null);
    try {
      const count = await importGuestConversationsToCloud(uid, guestConversations);
      if (count > 0) {
        // Clear local guest history after moving into cloud account
        const fresh = createNewConversation();
        setGuestConversations([fresh]);
        setGuestActiveId(fresh.id);
      }
    } catch {
      setCloudError('Could not sync local chats to your account.');
    } finally {
      setIsSyncingGuestChats(false);
    }
  }, [guestConversations, isCloudSyncActive, isSyncingGuestChats, uid]);

  const handleSignOut = useCallback(async () => {
    if (isStreaming) {
      handleStopStreaming();
    }
    setVerificationNotice(null);
    await signOut(auth);
  }, [handleStopStreaming, isStreaming]);

  const handleResendVerification = useCallback(async () => {
    if (!user) return;
    try {
      await sendEmailVerification(user);
      setVerificationNotice(`Verification email resent to ${user.email}.`);
    } catch {
      setVerificationNotice('Please wait a moment before requesting another verification email.');
    }
  }, [user]);

  const handleRefreshVerification = useCallback(async () => {
    if (!user) return;
    await user.reload();
    if (auth.currentUser?.emailVerified) {
      setUser({ ...auth.currentUser } as User);
      setVerificationNotice(null);
    } else {
      setVerificationNotice('Email is not verified yet. Check your inbox and spam folder.');
    }
  }, [user]);

  const currentMessages = activeConversation?.messages ?? [];
  const hasMessages =
    currentMessages.length > 0 || ((activeConversation?.messageCount ?? 0) > 0 && loadingCloudMessages);

  const userInitial =
    user?.displayName?.trim().charAt(0).toUpperCase() ||
    user?.email?.trim().charAt(0).toUpperCase() ||
    '';

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <ChatSidebar
        conversations={conversations}
        activeId={activeConversation?.id ?? ''}
        isOpenMobile={isMobileDrawerOpen}
        isCollapsedDesktop={isDesktopSidebarCollapsed}
        theme={theme}
        user={user}
        isCloudSyncActive={isCloudSyncActive}
        guestSyncCount={guestSyncCount}
        isSyncingGuestChats={isSyncingGuestChats}
        onCloseMobile={() => setIsMobileDrawerOpen(false)}
        onSelectConversation={handleSelectConversation}
        onNewChat={handleNewChat}
        onDeleteConversation={(id) => void handleDeleteConversation(id)}
        onClearAllHistory={() => void handleClearAllHistory()}
        onToggleTheme={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        onSignOut={() => void handleSignOut()}
        onImportGuestChats={() => void handleImportGuestChats()}
      />

      <div className="flex flex-1 flex-col min-w-0 h-full">
        {/* Top Bar: compact single-row header */}
        <header className="h-14 shrink-0 flex items-center justify-between gap-3 px-3 sm:px-5 border-b border-slate-200/80 dark:border-slate-800/80 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setIsMobileDrawerOpen(true)}
              aria-label="Open chat history"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-1.5 flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => setIsDesktopSidebarCollapsed((prev) => !prev)}
              aria-label={isDesktopSidebarCollapsed ? 'Show sidebar' : 'Hide sidebar'}
              className="hidden lg:flex min-h-[40px] min-w-[40px] -ml-1 items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <PanelLeft className="w-5 h-5" />
            </button>

            <h1 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 truncate">
              {hasMessages ? activeConversation?.title : 'Aryan AI'}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {hasMessages &&
              (confirmClearChat ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleClearCurrentChat()}
                    className="min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
                  >
                    Clear chat
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClearChat(false)}
                    className="min-h-[36px] px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmClearChat(true)}
                  aria-label="Clear current chat"
                  className="min-h-[40px] px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1.5 rounded-lg text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
                >
                  <Eraser className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">Clear chat</span>
                </button>
              ))}

            <button
              type="button"
              onClick={handleNewChat}
              aria-label="Start new chat"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Plus className="w-5 h-5" />
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => setIsMobileDrawerOpen(true)}
                aria-label="Account status"
                title={user.email || 'Signed in'}
                className="min-h-[40px] px-2.5 py-1 inline-flex items-center gap-2 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                {user.photoURL ? (
                  <img
                    src={user.photoURL}
                    alt={user.displayName || 'Account'}
                    referrerPolicy="no-referrer"
                    className="w-6 h-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="w-6 h-6 rounded-full bg-slate-200 dark:bg-slate-700 text-xs font-semibold flex items-center justify-center">
                    {userInitial}
                  </span>
                )}
                <span className="hidden md:inline max-w-[120px] truncate">
                  {user.displayName || user.email}
                </span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsAuthModalOpen(true)}
                className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>Sign in</span>
              </button>
            )}
          </div>
        </header>

        {/* Optional Email Verification / Cloud Notice Banner */}
        {user && !user.emailVerified && (
          <div className="shrink-0 px-4 py-2 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300">
            <span>
              {verificationNotice ||
                `Verify ${user.email} to sync your chat history across devices. You can keep chatting meanwhile.`}
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleResendVerification()}
                className="font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Resend link
              </button>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => void handleRefreshVerification()}
                className="font-medium text-slate-900 dark:text-slate-100 hover:underline whitespace-nowrap"
              >
                I&apos;ve verified
              </button>
            </div>
          </div>
        )}

        {cloudError && (
          <div
            role="alert"
            className="shrink-0 px-4 py-2 bg-red-50 dark:bg-red-950/40 border-b border-red-200 dark:border-red-900/60 flex items-center justify-between gap-3 text-xs text-red-700 dark:text-red-300"
          >
            <span>{cloudError}</span>
            <button
              type="button"
              onClick={() => setCloudError(null)}
              className="font-medium underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Scrollable Conversation Area */}
        <main className="relative flex-1 min-h-0 flex flex-col">
          <div
            ref={scrollContainerRef}
            onScroll={handleScroll}
            className="flex-1 overflow-y-auto px-3 sm:px-6 py-6"
          >
            {loadingCloudMessages && currentMessages.length === 0 ? (
              <div className="mx-auto max-w-3xl py-16 flex items-center justify-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading conversation...</span>
              </div>
            ) : !hasMessages ? (
              <div className="mx-auto max-w-2xl min-h-full flex flex-col items-center justify-center py-6 text-center">
                <BrandMark sizeClass="w-14 h-14 rounded-2xl shadow-sm" />
                <h2 className="mt-5 font-display text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100 text-balance">
                  How can I help you today?
                </h2>
                <p className="mt-2 max-w-md text-sm sm:text-[15px] text-slate-600 dark:text-slate-400 leading-relaxed">
                  Type a question below or tap the microphone to speak with Aryan AI.
                </p>

                <div className="mt-8 w-full grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
                  {STARTER_PROMPTS.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void sendMessage(item.prompt)}
                      className="min-h-[68px] p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-blue-400 dark:hover:border-blue-600 hover:bg-slate-50/70 dark:hover:bg-slate-800/60 transition-colors text-left focus-visible:outline-2 focus-visible:outline-blue-600"
                    >
                      <p className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {item.title}
                      </p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 line-clamp-2 leading-relaxed">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                  <span className="inline-flex items-center gap-1">
                    <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                    Voice input ready
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1">
                    {isCloudSyncActive ? (
                      <>
                        <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
                        Cloud sync active
                      </>
                    ) : (
                      'Free guest mode · Optional sign-in for cloud sync'
                    )}
                  </span>
                </div>
              </div>
            ) : (
              <div className="mx-auto max-w-3xl space-y-6 pb-4">
                {currentMessages.map((msg, idx) => {
                  const isLastAssistant =
                    isStreaming &&
                    idx === currentMessages.length - 1 &&
                    msg.role === 'assistant';
                  return (
                    <MessageBubble
                      key={msg.id}
                      message={msg}
                      isStreaming={isLastAssistant}
                    />
                  );
                })}
                <div ref={messagesEndRef} className="h-1" />
              </div>
            )}
          </div>

          {showScrollButton && hasMessages && (
            <button
              type="button"
              onClick={() => scrollToBottom('smooth')}
              aria-label="Scroll to latest message"
              className="absolute bottom-4 right-4 sm:right-8 z-10 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-md hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <ArrowDown className="w-4 h-4" />
            </button>
          )}
        </main>

        {/* Bottom Composer */}
        <ChatComposer
          value={inputText}
          isStreaming={isStreaming}
          isListening={voice.isListening}
          isTranscribing={voice.isTranscribing}
          interimText={voice.interimText}
          elapsedSeconds={voice.elapsedSeconds}
          captureMode={voice.captureMode}
          voiceError={voice.voiceError}
          onChange={(val) => {
            setInputText(val);
            if (!val.trim()) setUsedVoiceForDraft(false);
          }}
          onSend={() => void sendMessage()}
          onStopStreaming={handleStopStreaming}
          onStartVoice={() => void voice.startVoiceInput()}
          onStopVoice={voice.stopVoiceInput}
          onCancelVoice={voice.cancelVoiceInput}
          onDismissVoiceError={voice.clearVoiceError}
        />
      </div>

      <AuthModal isOpen={isAuthModalOpen} onClose={() => setIsAuthModalOpen(false)} />
    </div>
  );
}
