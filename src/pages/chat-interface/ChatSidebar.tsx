import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ChevronsDownUp, ChevronsUpDown, Plus, MessageCircle, PanelRightOpen, X, Pin, PinOff } from 'lucide-react';
import type { SidebarChatRow } from './chatThreadUtils';
import { CATEGORY_LABELS, CATEGORY_ORDER } from './categories';

interface ChatSidebarProps {
  chats: SidebarChatRow[];
  activeChatId: string | null;
  onChatSelect: (chatId: string) => void;
  onNewChat: () => void;
  onClose: () => void;
  onOpenInfoPanel?: () => void;
  chatListDisabled?: boolean;
  /** pin or unpin a thread at the top of the list */
  onTogglePin?: (chatId: string, pinned: boolean) => void;
  /** 'rail': drawn inside the app's left rail, with no frame or quote of its own */
  variant?: 'panel' | 'rail';
}

const ChatSidebar: React.FC<ChatSidebarProps> = ({
  chats,
  activeChatId,
  onChatSelect,
  onNewChat,
  onClose,
  onOpenInfoPanel,
  chatListDisabled = false,
  onTogglePin,
  variant = 'panel',
}) => {
  const rail = variant === 'rail';
  const groups = groupByCategory(chats);
  const [collapsed, setCollapsed] = useState<Set<string>>(() => loadCollapsed());
  useEffect(() => saveCollapsed(collapsed), [collapsed]);
  const allCollapsed = groups.length === 0 ? true : groups.every(([k]) => collapsed.has(k));
  const toggleGroup = (k: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  const toggleAll = () => setCollapsed(allCollapsed ? new Set() : new Set(groups.map(([k]) => k)));
  return (
    <div className={rail ? 'flex h-full min-h-0 w-full min-w-0 flex-col' : 'w-full min-w-0 bg-black/40 backdrop-blur-md border-r border-white/10 h-full max-h-screen overflow-y-auto flex flex-col'} data-testid={rail ? 'rail-conversations' : undefined}>
      {/* Header */}
      <div className={rail ? 'p-2' : 'p-4 border-b border-white/10'}>
        <div className={`flex items-center justify-between ${rail ? 'mb-2 px-1' : 'mb-4'}`}>
          <h2 className={rail ? 'text-xs uppercase tracking-wide text-gray-400' : 'text-lg font-semibold text-white'}>Conversations</h2>
          {groups.length > 0 && (
            <button
              type="button"
              onClick={toggleAll}
              aria-label={allCollapsed ? 'Expand all conversations' : 'Collapse all conversations'}
              title={allCollapsed ? 'Expand all' : 'Collapse all'}
              data-testid="conversations-toggle-all"
              className="ml-auto mr-1 rounded-md p-1.5 text-gray-400 hover:bg-white/10 hover:text-white"
            >
              {allCollapsed ? <ChevronsUpDown className="h-4 w-4" aria-hidden="true" /> : <ChevronsDownUp className="h-4 w-4" aria-hidden="true" />}
            </button>
          )}
          <button
            onClick={onClose}
            className="p-1 text-gray-400 hover:text-white transition-colors md:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        
        <button
          onClick={onNewChat}
          className={`w-full flex items-center bg-gradient-to-r from-purple-600 to-pink-600 rounded-lg hover:from-purple-700 hover:to-pink-700 transition-all duration-300 text-white font-medium ${
            rail ? 'space-x-2 px-2.5 py-2 text-xs' : 'space-x-3 px-4 py-3'
          }`}
        >
          <Plus className={rail ? 'w-4 h-4 shrink-0' : 'w-5 h-5'} />
          <span className="truncate">New Chat</span>
        </button>
        {onOpenInfoPanel && (
          <button
            type="button"
            onClick={onOpenInfoPanel}
            data-testid="conversations-info-panel"
            className="mt-1.5 flex w-full items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-2.5 py-2 text-xs font-medium text-white/85 hover:bg-white/10 hover:text-white md:hidden"
          >
            <PanelRightOpen className="h-4 w-4 shrink-0 text-purple-300" aria-hidden="true" />
            <span className="truncate">Info panel</span>
          </button>
        )}
      </div>

      {/* Chat List */}
      <div className={`flex-1 overflow-y-auto space-y-2 ${rail ? 'px-2 pb-2' : 'p-4'}`}>
        {chats.length === 0 ? (
          <div className="text-center py-12">
            <MessageCircle className="w-12 h-12 text-gray-500 mx-auto mb-4" />
            <p className="text-gray-400">No conversations yet</p>
            <p className="text-gray-500 text-sm">Start your first chat to get cosmic insights</p>
          </div>
        ) : (
          groups.map(([category, rows]) => (
            <div key={category} className="space-y-2">
              <button
                type="button"
                onClick={() => toggleGroup(category)}
                aria-expanded={!collapsed.has(category)}
                data-testid={`conversation-group-${category}`}
                className="flex w-full items-center gap-1 rounded-md px-1 pt-2 text-left text-xs uppercase tracking-wide text-gray-400 hover:text-white"
              >
                {collapsed.has(category) ? <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /> : <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{category === 'pinned' ? 'Pinned' : (CATEGORY_LABELS[category] ?? category)}</span>
                <span className="ml-auto normal-case tracking-normal text-gray-500">{rows.length}</span>
              </button>
              {!collapsed.has(category) && rows.map((chat) => (
            <div key={chat.id} className="group relative">
            <button
              type="button"
              disabled={chatListDisabled}
              onClick={() => onChatSelect(chat.id)}
              className={`w-full text-left p-3 rounded-lg transition-all duration-300 ${
                activeChatId === chat.id
                  ? 'bg-purple-600/30 border border-purple-500/30'
                  : 'hover:bg-white/5'
              } ${chatListDisabled ? 'opacity-60 cursor-not-allowed' : ''}`}
            >
              <div className="flex items-start space-x-3">
                <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center flex-shrink-0">
                  <MessageCircle className="w-4 h-4 text-white" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3 className="text-white font-medium truncate">{chat.name}</h3>
                  <p className="text-gray-400 text-sm truncate mt-1">{chat.lastMessage}</p>
                  <p className="text-gray-500 text-xs mt-1">{chat.timestamp}</p>
                </div>
              </div>
            </button>
            {onTogglePin && (
              <button
                type="button"
                aria-label={chat.pinned ? `Unpin ${chat.name}` : `Pin ${chat.name}`}
                aria-pressed={!!chat.pinned}
                onClick={() => onTogglePin(chat.id, !chat.pinned)}
                className={`absolute right-2 top-2 rounded-md p-1.5 text-gray-400 hover:bg-white/10 hover:text-white ${chat.pinned ? 'text-purple-300' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'}`}
              >
                {chat.pinned ? <PinOff className="h-4 w-4" /> : <Pin className="h-4 w-4" />}
              </button>
            )}
            </div>
              ))}
            </div>
          ))
        )}
      </div>

      {/* Cosmic Quote */}
      {!rail && (
      <div className="p-4 bg-gradient-to-t from-black/60 to-transparent">
        <div className="bg-white/5 rounded-lg p-3 border border-white/10">
          <p className="text-purple-300 text-sm italic">
            "The stars align to guide those who seek wisdom..."
          </p>
          <p className="text-gray-500 text-xs mt-1">- Ancient Vedic Wisdom</p>
        </div>
      </div>
      )}
    </div>
  );
};

export default ChatSidebar;
const COLLAPSED_KEY = 'astra_chat_groups_collapsed_v2';
const DEFAULT_RAIL_COLLAPSED = ['pinned', 'general', ...CATEGORY_ORDER];

function loadCollapsed(): Set<string> {
  // Always open collapsed on initial mount for both rail and panel variants so past threads never clutter the sidebar on open.
  return new Set(DEFAULT_RAIL_COLLAPSED);
}

function saveCollapsed(s: Set<string>): void {
  try {
    localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...s]));
  } catch {
    // storage blocked
  }
}

/** Rows grouped under their category, General Reading first, in the fixed order of docs/reading-engine/51. */
export function groupByCategory(chats: SidebarChatRow[]): Array<[string, SidebarChatRow[]]> {
  const groups = new Map<string, SidebarChatRow[]>();
  const pinned = chats.filter((c) => c.pinned);
  for (const c of chats.filter((x) => !x.pinned)) {
    const k = CATEGORY_ORDER.includes(c.category) ? c.category : 'general';
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(c);
  }
  const out: Array<[string, SidebarChatRow[]]> = CATEGORY_ORDER.filter((k) => groups.has(k)).map((k) => [k, groups.get(k)!]);
  return pinned.length ? [['pinned', pinned], ...out] : out;
}
