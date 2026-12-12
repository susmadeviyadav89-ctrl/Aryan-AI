import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Cloud,
  LogIn,
  LogOut,
  MessageSquare,
  Moon,
  Plus,
  Search,
  Sun,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type { Conversation, ThemeMode } from '../types/chat';
import { formatRelativeDay, formatTime } from '../utils/storage';
import { BrandMark } from './BrandMark';

interface ChatSidebarProps {
  conversations: Conversation[];
  activeId: string;
  isOpenMobile: boolean;
  isCollapsedDesktop: boolean;
  theme: ThemeMode;
  user: User | null;
  isCloudSyncActive: boolean;
  guestSyncCount: number;
  isSyncingGuestChats: boolean;
  onCloseMobile: () => void;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onDeleteConversation: (id: string) => void;
  onClearAllHistory: () => void;
  onToggleTheme: () => void;
  onOpenAuth: () => void;
  onSignOut: () => void;
  onImportGuestChats: () => void;
}

const GROUP_ORDER: Array<'Today' | 'Yesterday' | 'Previous 7 days' | 'Older'> = [
  'Today',
  'Yesterday',
  'Previous 7 days',
  'Older',
];

export function ChatSidebar({
  conversations,
  activeId,
  isOpenMobile,
  isCollapsedDesktop,
  theme,
  user,
  isCloudSyncActive,
  guestSyncCount,
  isSyncingGuestChats,
  onCloseMobile,
  onSelectConversation,
  onNewChat,
  onDeleteConversation,
  onClearAllHistory,
  onToggleTheme,
  onOpenAuth,
  onSignOut,
  onImportGuestChats,
}: ChatSidebarProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const nonEmptyConversations = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return conversations
      .filter((conv) => (conv.messageCount ?? conv.messages.length) > 0 || conv.id === activeId)
      .filter((conv) => {
        if (!query) return true;
        if (conv.title.toLowerCase().includes(query)) return true;
        return conv.messages.some((m) => m.text.toLowerCase().includes(query));
      })
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }, [conversations, activeId, searchQuery]);

  const groupedConversations = useMemo(() => {
    const groups: Record<string, Conversation[]> = {
      Today: [],
      Yesterday: [],
      'Previous 7 days': [],
      Older: [],
    };
    for (const conv of nonEmptyConversations) {
      const group = formatRelativeDay(conv.updatedAt);
      groups[group].push(conv);
    }
    return groups;
  }, [nonEmptyConversations]);

  const historyCount = conversations.filter((c) => (c.messageCount ?? c.messages.length) > 0).length;

  const userInitial =
    user?.displayName?.trim().charAt(0).toUpperCase() ||
    user?.email?.trim().charAt(0).toUpperCase() ||
    'A';

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800">
      {/* Sidebar Header */}
      <div className="flex h-14 shrink-0 items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark sizeClass="w-8 h-8 rounded-lg" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            Aryan AI
          </span>
        </div>
        <button
          type="button"
          onClick={onCloseMobile}
          aria-label="Close chat history"
          className="lg:hidden min-h-[44px] min-w-[44px] -mr-2 flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* New Chat & Search */}
      <div className="p-3 space-y-2.5 shrink-0">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="w-full min-h-[44px] px-4 py-2 flex items-center justify-center gap-2 rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white text-sm font-medium transition-all whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          <Plus className="w-4 h-4 shrink-0" />
          <span>New chat</span>
        </button>

        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search chat history"
            aria-label="Search chat history"
            className="w-full h-10 pl-9 pr-3 rounded-lg bg-slate-100 dark:bg-slate-800/80 border border-transparent focus:border-slate-300 dark:focus:border-slate-700 focus:bg-white dark:focus:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 outline-none transition-colors"
          />
        </div>
      </div>

      {/* Conversation History List */}
      <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-4">
        {nonEmptyConversations.length === 0 ? (
          <div className="px-3 py-8 text-center">
            <p className="text-sm text-slate-500 dark:text-slate-400">
              {searchQuery.trim()
                ? 'No matching conversations found.'
                : 'Your saved conversations will appear here.'}
            </p>
          </div>
        ) : (
          GROUP_ORDER.map((groupLabel) => {
            const items = groupedConversations[groupLabel];
            if (!items || items.length === 0) return null;
            return (
              <div key={groupLabel} className="space-y-1">
                <h2 className="px-2.5 py-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                  {groupLabel}
                </h2>
                <ul className="space-y-0.5">
                  {items.map((conv) => {
                    const isActive = conv.id === activeId;
                    const msgCount = conv.messageCount ?? conv.messages.length;
                    return (
                      <li key={conv.id} className="group relative flex items-center">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectConversation(conv.id);
                            onCloseMobile();
                          }}
                          className={`w-full min-h-[44px] pl-2.5 pr-10 py-2 rounded-lg text-left transition-colors flex items-start gap-2.5 focus-visible:outline-2 focus-visible:outline-blue-600 ${
                            isActive
                              ? 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/50'
                          }`}
                        >
                          <MessageSquare
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isActive
                                ? 'text-blue-600 dark:text-blue-400'
                                : 'text-slate-400 dark:text-slate-500'
                            }`}
                          />
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate leading-snug">
                              {conv.title}
                            </p>
                            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums truncate">
                              {msgCount === 0
                                ? 'Empty draft'
                                : `${msgCount} ${msgCount === 1 ? 'message' : 'messages'} · ${formatTime(conv.updatedAt)}`}
                            </p>
                          </div>
                        </button>

                        {msgCount > 0 && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteConversation(conv.id);
                            }}
                            aria-label={`Delete conversation ${conv.title}`}
                            className="absolute right-1 min-h-[36px] min-w-[36px] flex items-center justify-center rounded-md text-slate-400 hover:text-red-600 hover:bg-red-50 dark:text-slate-500 dark:hover:text-red-400 dark:hover:bg-red-950/40 opacity-100 lg:opacity-0 lg:group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })
        )}
      </div>

      {/* Optional Account & Sync Section + Theme/Clear Footer */}
      <div className="shrink-0 p-3 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
        {isCloudSyncActive && guestSyncCount > 0 && (
          <button
            type="button"
            onClick={onImportGuestChats}
            disabled={isSyncingGuestChats}
            className="w-full min-h-[40px] px-3 py-1.5 flex items-center justify-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors disabled:opacity-60"
          >
            <UploadCloud className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>
              {isSyncingGuestChats
                ? 'Syncing local chats...'
                : `Sync ${guestSyncCount} local ${guestSyncCount === 1 ? 'chat' : 'chats'} to cloud`}
            </span>
          </button>
        )}

        {user ? (
          <div className="flex items-center justify-between gap-2 px-1 py-0.5">
            <div className="flex items-center gap-2.5 min-w-0">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'User avatar'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center justify-center shrink-0">
                  {userInitial}
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                  {user.displayName || user.email || 'Signed in'}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                  <Cloud className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span>{isCloudSyncActive ? 'Cloud sync active' : 'Verify email to sync'}</span>
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out"
              title="Sign out"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 px-1">
            <div className="min-w-0">
              <p className="text-xs font-medium text-slate-700 dark:text-slate-200">Guest mode</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Saved locally on this device
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onOpenAuth();
                onCloseMobile();
              }}
              className="min-h-[40px] px-3 py-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          </div>
        )}

        {confirmClearAll ? (
          <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 space-y-2">
            <p className="text-xs font-medium text-slate-700 dark:text-slate-200">
              Delete all {historyCount} saved {historyCount === 1 ? 'chat' : 'chats'}?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  onClearAllHistory();
                  setConfirmClearAll(false);
                }}
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                Delete all
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="flex-1 min-h-[36px] px-3 py-1.5 rounded-lg bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-600 text-xs font-medium transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 dark:border-slate-800/80">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
              className="min-h-[40px] px-2.5 py-1.5 flex items-center gap-2 rounded-lg text-xs font-medium text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
            >
              {theme === 'light' ? (
                <>
                  <Moon className="w-4 h-4 shrink-0" />
                  <span>Dark mode</span>
                </>
              ) : (
                <>
                  <Sun className="w-4 h-4 shrink-0" />
                  <span>Light mode</span>
                </>
              )}
            </button>

            {historyCount > 0 && (
              <button
                type="button"
                onClick={() => setConfirmClearAll(true)}
                className="min-h-[40px] px-2.5 py-1.5 flex items-center gap-1.5 rounded-lg text-xs font-medium text-slate-500 hover:text-red-600 hover:bg-red-50 dark:text-slate-400 dark:hover:text-red-400 dark:hover:bg-red-950/30 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span>Clear history</span>
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-all duration-200 overflow-hidden ${
          isCollapsedDesktop ? 'w-0 border-r-0' : 'w-72'
        }`}
        aria-label="Chat history sidebar"
      >
        <div className="w-72 h-full">{sidebarContent}</div>
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside
            className="relative w-80 max-w-[85vw] h-full z-10 shadow-2xl"
            aria-label="Mobile chat history drawer"
          >
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
