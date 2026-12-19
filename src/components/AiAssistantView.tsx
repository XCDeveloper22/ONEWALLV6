import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Check,
  Code2,
  Copy,
  FileText,
  History,
  Loader2,
  Menu,
  MessageSquare,
  Paperclip,
  PenLine,
  Plus,
  RefreshCw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type KeyboardEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type AssistantConversation,
  type AssistantMessage,
  type AssistantMode,
  AssistantServiceError,
  clearAssistantConversations,
  createConversationId,
  createMessageId,
  deriveConversationTitle,
  loadAssistantConversations,
  saveAssistantConversations,
  sendAssistantMessage,
} from '../services/aiAssistantService';
import { AiMarkdownContent } from './AiMarkdownContent';
import { UserAvatar } from './UserAvatar';

interface AiAssistantViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  onBackToThreads?: () => void;
  embeddedInMessages?: boolean;
}

interface AttachedFileContext {
  name: string;
  content: string;
}

const MODE_OPTIONS: Array<{
  id: AssistantMode;
  label: string;
  shortLabel: string;
  description: string;
  icon: typeof MessageSquare;
}> = [
  {
    id: 'general',
    label: 'General',
    shortLabel: 'General',
    description: 'Clear answers for campus life, planning, and quick questions.',
    icon: MessageSquare,
  },
  {
    id: 'study',
    label: 'Study Tutor',
    shortLabel: 'Study',
    description: 'Step-by-step explanations, worked examples, and practice quizzes.',
    icon: BookOpen,
  },
  {
    id: 'writing',
    label: 'Writing Help',
    shortLabel: 'Writing',
    description: 'Outlines, edits, grammar cleanup, and clearer essays or posts.',
    icon: PenLine,
  },
  {
    id: 'code',
    label: 'Code Helper',
    shortLabel: 'Code',
    description: 'Debugging help, clean snippets, and technical walkthroughs.',
    icon: Code2,
  },
];

const STARTER_PROMPTS: Record<AssistantMode, Array<{ title: string; prompt: string }>> = {
  general: [
    {
      title: 'Build a weekly schedule',
      prompt: 'Help me plan a realistic weekly schedule balancing 5 classes, review sessions, and rest.',
    },
    {
      title: 'Prepare for a group project',
      prompt: 'Give me a simple checklist to kick off a 4-person college group project and divide tasks fairly.',
    },
    {
      title: 'Draft an event announcement',
      prompt: 'Write a short, friendly ONEWALL feed announcement for our campus study night this Friday at 6 PM.',
    },
    {
      title: 'Compare note-taking methods',
      prompt: 'Compare Cornell notes, outlining, and active recall so I can pick the best one for finals.',
    },
  ],
  study: [
    {
      title: 'Explain a tough concept',
      prompt: 'Explain the difference between mitosis and meiosis using a simple comparison table and memory tips.',
    },
    {
      title: 'Quiz me for an exam',
      prompt: 'Create a 5-question multiple-choice quiz on basic economics (supply and demand), then put the answer key at the bottom.',
    },
    {
      title: 'Summarize my notes',
      prompt: 'I am going to paste my lecture notes. Turn them into key takeaways, definitions, and 3 likely exam questions.',
    },
    {
      title: 'Walk through a formula',
      prompt: 'Walk me through compound interest step by step with one realistic student savings example.',
    },
  ],
  writing: [
    {
      title: 'Outline a research paper',
      prompt: 'Create a clean outline for a 1,500-word paper about how sleep schedules affect student focus.',
    },
    {
      title: 'Polish my paragraph',
      prompt: 'Help me tighten and clarify a paragraph I will paste next while keeping my own natural voice.',
    },
    {
      title: 'Write a polite email to a professor',
      prompt: 'Draft a concise, respectful email asking my professor to clarify the deadline and rubric for our upcoming lab report.',
    },
    {
      title: 'Tighten a presentation script',
      prompt: 'Give me 3 strong opening hooks for a 5-minute class presentation on renewable energy.',
    },
  ],
  code: [
    {
      title: 'Debug an error message',
      prompt: 'Explain the most common causes of "TypeError: Cannot read properties of undefined" in React and how to fix each one cleanly.',
    },
    {
      title: 'Review a function',
      prompt: 'I will paste a TypeScript function next. Point out any edge cases, bugs, or cleaner ways to write it.',
    },
    {
      title: 'Explain async / await',
      prompt: 'Explain async/await and Promise.all in JavaScript using a short practical example.',
    },
    {
      title: 'Design a SQL table',
      prompt: 'Design a clean PostgreSQL schema for a student task tracker with courses, assignments, and due dates.',
    },
  ],
};

const MAX_ATTACHMENT_BYTES = 120 * 1024;
const ALLOWED_ATTACHMENT_EXT = /\.(txt|md|markdown|csv|json|js|jsx|ts|tsx|py|sql|html|css|xml|yaml|yml)$/i;

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d`;
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function AiAssistantView({
  user,
  displayName,
  avatarUrl,
  onBackToThreads,
  embeddedInMessages = false,
}: AiAssistantViewProps) {
  const [conversations, setConversations] = useState<AssistantConversation[]>(() =>
    loadAssistantConversations(user.id),
  );
  const [activeId, setActiveId] = useState<string | null>(() => {
    const initial = loadAssistantConversations(user.id);
    return initial[0]?.id ?? null;
  });
  const [draft, setDraft] = useState('');
  const [mode, setMode] = useState<AssistantMode>('general');
  const [searchTerm, setSearchTerm] = useState('');
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [attachment, setAttachment] = useState<AttachedFileContext | null>(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isSending, setIsSending] = useState(false);
  const [errorState, setErrorState] = useState<{
    message: string;
    needsEdgeDeploy: boolean;
  } | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [copiedDeployCmd, setCopiedDeployCmd] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Sync storage when user changes
  useEffect(() => {
    const loaded = loadAssistantConversations(user.id);
    setConversations(loaded);
    setActiveId(loaded[0]?.id ?? null);
    setErrorState(null);
  }, [user.id]);

  // Persist conversations per user
  useEffect(() => {
    saveAssistantConversations(user.id, conversations);
  }, [user.id, conversations]);

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) ?? null,
    [conversations, activeId],
  );

  // Keep mode synced when switching threads
  useEffect(() => {
    if (activeConversation) {
      setMode(activeConversation.mode);
    }
  }, [activeConversation?.id]);

  // Auto-scroll to latest message
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [activeConversation?.messages.length, isSending]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [draft]);

  // Abort pending request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, searchTerm]);

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];
  const starters = STARTER_PROMPTS[mode];

  function handleStartNewChat() {
    abortRef.current?.abort();
    setIsSending(false);
    setActiveId(null);
    setDraft('');
    setAttachment(null);
    setAttachmentError(null);
    setErrorState(null);
    setIsSidebarOpen(false);
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }

  function handleSelectConversation(convId: string) {
    if (convId === activeId) {
      setIsSidebarOpen(false);
      return;
    }
    abortRef.current?.abort();
    setIsSending(false);
    setActiveId(convId);
    setErrorState(null);
    setIsSidebarOpen(false);
  }

  function handleDeleteConversation(convId: string) {
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== convId);
      if (activeId === convId) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  function handleConfirmClearAll() {
    abortRef.current?.abort();
    setIsSending(false);
    setConversations([]);
    setActiveId(null);
    setConfirmClearAll(false);
    setErrorState(null);
    clearAssistantConversations(user.id);
  }

  function handleModeChange(nextMode: AssistantMode) {
    setMode(nextMode);
    if (activeConversation) {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversation.id ? { ...c, mode: nextMode } : c)),
      );
    }
  }

  function handleAttachmentChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    setAttachmentError(null);
    if (!file) return;

    if (!ALLOWED_ATTACHMENT_EXT.test(file.name)) {
      setAttachmentError('Attach a plain text, markdown, CSV, JSON, or code file.');
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachmentError('File is too large. Keep attached context under 120 KB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      if (!text.trim()) {
        setAttachmentError('That file appears to be empty.');
        return;
      }
      setAttachment({ name: file.name, content: text.slice(0, 12000) });
    };
    reader.onerror = () => {
      setAttachmentError('Could not read that file. Try pasting its text instead.');
    };
    reader.readAsText(file);
  }

  async function submitPrompt(
    rawText: string,
    options?: { retryExistingConvId?: string; baseMessages?: AssistantMessage[] },
  ) {
    const trimmed = rawText.trim();
    if (!trimmed || isSending) return;

    setErrorState(null);
    setAttachmentError(null);
    const nowIso = new Date().toISOString();
    const attachedContext = attachment;

    let targetConvId = options?.retryExistingConvId ?? activeConversation?.id ?? null;
    let updatedHistory: AssistantMessage[] = [];

    if (options?.baseMessages && targetConvId) {
      updatedHistory = options.baseMessages;
    } else {
      const userMsg: AssistantMessage = {
        id: createMessageId(),
        role: 'user',
        content: trimmed,
        createdAt: nowIso,
        mode,
        ...(attachedContext ? { attachmentName: attachedContext.name } : {}),
      };

      if (!targetConvId) {
        targetConvId = createConversationId();
        const newConv: AssistantConversation = {
          id: targetConvId,
          title: deriveConversationTitle(trimmed),
          mode,
          messages: [userMsg],
          updatedAt: nowIso,
        };
        updatedHistory = newConv.messages;
        setConversations((prev) => [newConv, ...prev]);
        setActiveId(targetConvId);
      } else {
        const existing = conversations.find((c) => c.id === targetConvId);
        updatedHistory = [...(existing?.messages ?? []), userMsg];
        setConversations((prev) => {
          const next = prev.map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  mode,
                  title: c.messages.length === 0 ? deriveConversationTitle(trimmed) : c.title,
                  messages: updatedHistory,
                  updatedAt: nowIso,
                }
              : c,
          );
          return next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        });
      }

      setDraft('');
      setAttachment(null);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsSending(true);

    try {
      const result = await sendAssistantMessage({
        messages: updatedHistory.map((m) => ({ role: m.role, content: m.content })),
        mode,
        contextText: attachedContext?.content,
        signal: controller.signal,
      });

      const assistantMsg: AssistantMessage = {
        id: createMessageId(),
        role: 'assistant',
        content: result.reply,
        createdAt: new Date().toISOString(),
        mode,
      };

      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === targetConvId
              ? {
                  ...c,
                  messages: [...updatedHistory, assistantMsg],
                  updatedAt: assistantMsg.createdAt,
                }
              : c,
          )
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
      );
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (err instanceof AssistantServiceError) {
        setErrorState({
          message: err.message,
          needsEdgeDeploy: err.needsEdgeDeploy,
        });
      } else {
        setErrorState({
          message: err instanceof Error ? err.message : 'Something went wrong. Please try again.',
          needsEdgeDeploy: false,
        });
      }
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsSending(false);
    }
  }

  function handleStopGeneration() {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsSending(false);
  }

  function handleRegenerateLast() {
    if (!activeConversation || isSending) return;
    const msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;
    // Drop trailing assistant message if present so we re-answer the last user prompt
    if (msgs[msgs.length - 1].role === 'assistant') {
      msgs.pop();
    }
    const lastUser = msgs[msgs.length - 1];
    if (!lastUser || lastUser.role !== 'user') return;

    setConversations((prev) =>
      prev.map((c) => (c.id === activeConversation.id ? { ...c, messages: msgs } : c)),
    );
    void submitPrompt(lastUser.content, {
      retryExistingConvId: activeConversation.id,
      baseMessages: msgs,
    });
  }

  function handleRetryAfterError() {
    if (!activeConversation || isSending) return;
    const lastUser = [...activeConversation.messages].reverse().find((m) => m.role === 'user');
    if (!lastUser) return;
    void submitPrompt(lastUser.content, {
      retryExistingConvId: activeConversation.id,
      baseMessages: activeConversation.messages,
    });
  }

  function handleComposerKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void submitPrompt(draft);
    }
  }

  async function handleCopyMessage(msg: AssistantMessage) {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedMessageId(msg.id);
      window.setTimeout(() => setCopiedMessageId(null), 1600);
    } catch {
      // Clipboard unavailable
    }
  }

  async function handleCopyDeployCmd() {
    try {
      await navigator.clipboard.writeText('supabase functions deploy onewall-ai');
      setCopiedDeployCmd(true);
      window.setTimeout(() => setCopiedDeployCmd(false), 1800);
    } catch {
      // Clipboard unavailable
    }
  }

  const sidebarContent = (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 border-b border-black/[0.08] dark:border-white/[0.10] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-serif text-[15px] font-bold tracking-tight text-[#1C1014] dark:text-zinc-100">
            Conversations
          </h2>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="lg:hidden w-8 h-8 rounded-lg flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
            aria-label="Close conversation list"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={handleStartNewChat}
          className="w-full h-9 px-3 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>New chat</span>
        </button>

        {conversations.length > 0 && (
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-[#6B5058] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search assistant conversations"
              className="w-full h-8 pl-8 pr-3 rounded-lg glass-input text-[13px] text-[#1C1014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none focus:border-[#881337]/50 dark:focus:border-rose-400/50"
            />
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-2 space-y-1">
        {filteredConversations.length === 0 ? (
          <p className="px-2.5 py-6 text-center text-[13px] text-[#6B5058] dark:text-zinc-400">
            {conversations.length === 0
              ? 'Your saved chats will appear here.'
              : 'No chats match your search.'}
          </p>
        ) : (
          filteredConversations.map((conv) => {
            const isSelected = conv.id === activeId;
            return (
              <div
                key={conv.id}
                className={`group flex items-center gap-1.5 rounded-xl px-2.5 py-2 transition-colors ${
                  isSelected
                    ? 'bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-200'
                    : 'text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => handleSelectConversation(conv.id)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <p className="text-[13px] font-medium truncate leading-snug">{conv.title}</p>
                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums mt-0.5 truncate">
                    {MODE_OPTIONS.find((m) => m.id === conv.mode)?.shortLabel ?? 'General'} ·{' '}
                    {formatRelativeTime(conv.updatedAt)}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteConversation(conv.id)}
                  aria-label={`Delete conversation ${conv.title}`}
                  title="Delete chat"
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-7 h-7 rounded-lg flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 transition-all shrink-0 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {conversations.length > 0 && (
        <div className="p-2.5 border-t border-black/[0.08] dark:border-white/[0.10] shrink-0">
          {confirmClearAll ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="flex-1 h-8 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Confirm clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClearAll(false)}
                className="h-8 px-2.5 rounded-lg border border-black/[0.10] dark:border-white/[0.14] text-[12px] font-medium text-[#4A353C] dark:text-zinc-300 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmClearAll(true)}
              className="w-full h-8 px-2.5 rounded-lg text-[12px] font-medium text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear history</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  const visibleMessages = activeConversation?.messages ?? [];

  return (
    <div className="relative flex flex-1 min-h-0 w-full overflow-hidden bg-white dark:bg-[#0B0D14]">
      {/* Desktop Conversation Sidebar (standalone mode only) */}
      {!embeddedInMessages && (
        <aside
          aria-label="Assistant chat history"
          className="hidden lg:flex w-[264px] shrink-0 flex-col border-r border-black/[0.08] dark:border-white/[0.10] bg-zinc-50/70 dark:bg-[#0D1018]"
        >
          {sidebarContent}
        </aside>
      )}

      {/* Conversation History Drawer */}
      {isSidebarOpen && (
        <div className={`${embeddedInMessages ? '' : 'lg:hidden'} fixed inset-0 z-50 flex`}>
          <button
            type="button"
            aria-label="Close overlay"
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] cursor-pointer"
          />
          <aside
            aria-label="Assistant chat history"
            className="relative z-10 w-[280px] max-w-[85vw] h-full bg-white dark:bg-[#0D1018] border-r border-black/[0.10] dark:border-white/[0.12] shadow-2xl flex flex-col"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Assistant Pane */}
      <section className="flex-1 min-w-0 min-h-0 flex flex-col">
        {/* Top Bar */}
        <header className="shrink-0 min-h-[56px] px-3 sm:px-5 py-2 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center justify-between gap-2.5 bg-white/90 dark:bg-[#0B0D14]/90 backdrop-blur-md">
          <div className="flex items-center gap-2 min-w-0">
            {onBackToThreads && (
              <button
                type="button"
                onClick={onBackToThreads}
                aria-label="Back to messages"
                className="md:hidden w-9 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center justify-center text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open chat history"
              title="Saved chats"
              className={`${embeddedInMessages ? '' : 'lg:hidden'} w-9 h-9 rounded-xl border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center justify-center text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06] shrink-0 cursor-pointer`}
            >
              {embeddedInMessages ? (
                <History className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Menu className="w-4 h-4" aria-hidden="true" />
              )}
            </button>
            <img
              src="/onewallnewlogo.png"
              alt="ONEWALL Assistant"
              className="w-7 h-7 rounded-full object-cover border border-black/[0.10] dark:border-white/[0.15] shrink-0"
            />
            <div className="min-w-0">
              <h1 className="font-serif text-[15px] sm:text-[16px] font-bold tracking-tight text-[#1C1014] dark:text-zinc-50 truncate leading-tight">
                {activeConversation ? activeConversation.title : 'AI Assistant'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Mode Segmented Control */}
            <div
              role="radiogroup"
              aria-label="Assistant mode"
              className="hidden sm:inline-flex items-center p-0.5 rounded-xl bg-black/[0.05] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.08] shrink-0"
            >
              {MODE_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = mode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => handleModeChange(opt.id)}
                    className={`h-8 px-2.5 rounded-lg inline-flex items-center gap-1.5 text-[12.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-white dark:bg-zinc-900 text-[#881337] dark:text-rose-300 shadow-xs'
                        : 'text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-100'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{opt.shortLabel}</span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={handleStartNewChat}
              title="New chat"
              className="h-9 px-2.5 rounded-xl border border-black/[0.08] dark:border-white/[0.10] inline-flex items-center gap-1 text-[12.5px] font-semibold text-[#881337] dark:text-rose-300 hover:bg-[#881337]/8 dark:hover:bg-rose-500/12 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>New</span>
            </button>
          </div>
        </header>

        {/* Mobile Mode Switcher */}
        <div
          role="radiogroup"
          aria-label="Assistant mode"
          className="sm:hidden shrink-0 px-3 py-2 border-b border-black/[0.08] dark:border-white/[0.10] flex items-center gap-1.5 overflow-x-auto no-scrollbar"
        >
          {MODE_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            const active = mode === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleModeChange(opt.id)}
                className={`h-8 px-3 rounded-lg inline-flex items-center gap-1.5 text-[12.5px] font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#881337]/10 dark:bg-rose-500/18 border-[#881337]/30 dark:border-rose-400/30 text-[#881337] dark:text-rose-200'
                    : 'border-black/[0.08] dark:border-white/[0.10] text-[#5C434B] dark:text-zinc-400'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{opt.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* Conversation Thread / Empty State */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-6">
          <div className="max-w-3xl mx-auto">
            {visibleMessages.length === 0 ? (
              <div className="pt-4 sm:pt-10 space-y-8">
                <div className="space-y-2.5 text-center max-w-xl mx-auto">
                  <img
                    src="/onewallnewlogo.png"
                    alt="ONEWALL"
                    className="w-12 h-12 rounded-full object-cover mx-auto border border-black/[0.10] dark:border-white/[0.15]"
                  />
                  <h2 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1014] dark:text-zinc-50">
                    What are you working on today?
                  </h2>
                  <p className="text-[14.5px] text-[#5C434B] dark:text-zinc-400 leading-relaxed">
                    {activeModeMeta.description}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {starters.map((item) => (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void submitPrompt(item.prompt)}
                      className="p-4 rounded-2xl border border-black/[0.08] dark:border-white/[0.10] bg-zinc-50/70 dark:bg-white/[0.03] hover:bg-white dark:hover:bg-white/[0.06] hover:border-[#881337]/30 dark:hover:border-rose-400/35 text-left transition-colors cursor-pointer"
                    >
                      <p className="text-[14px] font-semibold text-[#1C1014] dark:text-zinc-100 leading-snug">
                        {item.title}
                      </p>
                      <p className="text-[12.5px] text-[#5C434B] dark:text-zinc-400 leading-relaxed mt-1 line-clamp-2">
                        {item.prompt}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6">
                {visibleMessages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isLastAssistant = !isUser && idx === visibleMessages.length - 1;
                  return (
                    <article
                      key={msg.id}
                      className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
                    >
                      {!isUser && (
                        <img
                          src="/onewallnewlogo.png"
                          alt="ONEWALL Assistant"
                          className="w-8 h-8 rounded-full object-cover border border-black/[0.10] dark:border-white/[0.15] shrink-0 mt-0.5"
                        />
                      )}

                      <div
                        className={`min-w-0 ${
                          isUser ? 'max-w-[85%] sm:max-w-[75%]' : 'flex-1 max-w-full'
                        }`}
                      >
                        {isUser ? (
                          <div className="rounded-2xl rounded-tr-sm bg-[#881337] text-white px-4 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-wrap break-words">
                            {msg.attachmentName && (
                              <div className="mb-1.5 inline-flex items-center gap-1.5 text-[12px] text-rose-100 font-mono">
                                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate max-w-[220px]">{msg.attachmentName}</span>
                              </div>
                            )}
                            <div>{msg.content}</div>
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <AiMarkdownContent content={msg.content} />
                            <div className="flex items-center gap-3 pt-1 text-[12px] text-[#6B5058] dark:text-zinc-400">
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg)}
                                className="inline-flex items-center gap-1 hover:text-[#1C1014] dark:hover:text-zinc-100 transition-colors cursor-pointer"
                              >
                                {copiedMessageId === msg.id ? (
                                  <>
                                    <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                    <span className="text-emerald-700 dark:text-emerald-400">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Copy</span>
                                  </>
                                )}
                              </button>
                              {isLastAssistant && !isSending && (
                                <button
                                  type="button"
                                  onClick={handleRegenerateLast}
                                  className="inline-flex items-center gap-1 hover:text-[#1C1014] dark:hover:text-zinc-100 transition-colors cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>Regenerate</span>
                                </button>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      {isUser && (
                        <UserAvatar
                          src={avatarUrl}
                          name={displayName}
                          user={user}
                          className="w-8 h-8 border border-black/10 dark:border-white/15 shrink-0 mt-0.5"
                          initialsClassName="text-[11px]"
                        />
                      )}
                    </article>
                  );
                })}

                {isSending && (
                  <div className="flex gap-3 items-start" role="status" aria-live="polite">
                    <img
                      src="/onewallnewlogo.png"
                      alt="ONEWALL Assistant"
                      className="w-8 h-8 rounded-full object-cover border border-black/[0.10] dark:border-white/[0.15] shrink-0"
                    />
                    <div className="pt-1.5 inline-flex items-center gap-2 text-[13.5px] text-[#5C434B] dark:text-zinc-400">
                      <Loader2 className="w-4 h-4 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
                      <span>Thinking...</span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Error Banner */}
            {errorState && (
              <div
                role="alert"
                className="mt-5 rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] dark:bg-rose-500/[0.10] p-4 space-y-2.5"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle
                    className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[13.5px] font-semibold text-rose-900 dark:text-rose-200">
                      {errorState.message}
                    </p>
                    {errorState.needsEdgeDeploy && (
                      <div className="pt-1 space-y-2 text-[12.5px] text-[#4A353C] dark:text-zinc-300">
                        <p>
                          Your assistant backend is ready at{' '}
                          <code className="font-mono text-[12px] px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.10]">
                            supabase/functions/onewall-ai/index.ts
                          </code>{' '}
                          and reads your Supabase{' '}
                          <code className="font-mono text-[12px] px-1 py-0.5 rounded bg-black/[0.06] dark:bg-white/[0.10]">
                            GEMINI_API_KEY
                          </code>{' '}
                          Edge Function secret. Deploy it once from your terminal:
                        </p>
                        <div className="flex items-center gap-2 rounded-xl bg-zinc-950 text-zinc-100 px-3 py-2 border border-white/10">
                          <code className="font-mono text-[12px] flex-1 truncate">
                            supabase functions deploy onewall-ai
                          </code>
                          <button
                            type="button"
                            onClick={() => void handleCopyDeployCmd()}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-zinc-300 hover:text-white shrink-0 cursor-pointer whitespace-nowrap"
                          >
                            {copiedDeployCmd ? (
                              <>
                                <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                                <span className="text-emerald-400">Copied</span>
                              </>
                            ) : (
                              <>
                                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Copy</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
                {activeConversation && activeConversation.messages.length > 0 && (
                  <div className="pl-6">
                    <button
                      type="button"
                      onClick={handleRetryAfterError}
                      className="h-8 px-3 rounded-lg border border-rose-600/30 dark:border-rose-400/35 text-[12.5px] font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            <div ref={messagesEndRef} className="h-2" />
          </div>
        </div>

        {/* Composer */}
        <footer className="shrink-0 px-3 sm:px-6 pb-3 sm:pb-4 pt-2 border-t border-black/[0.08] dark:border-white/[0.10] bg-white/95 dark:bg-[#0B0D14]/95">
          <div className="max-w-3xl mx-auto space-y-2">
            {(attachment || attachmentError) && (
              <div className="flex flex-wrap items-center gap-2">
                {attachment && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-black/[0.10] dark:border-white/[0.12] bg-zinc-50 dark:bg-white/[0.05] text-[12px] font-mono text-[#2A1C21] dark:text-zinc-200">
                    <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                    <span className="truncate max-w-[240px]">{attachment.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachment(null)}
                      aria-label="Remove attached file"
                      className="text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </span>
                )}
                {attachmentError && (
                  <span className="text-[12px] font-medium text-rose-700 dark:text-rose-300">
                    {attachmentError}
                  </span>
                )}
              </div>
            )}

            <div className="flex items-end gap-2 rounded-2xl border border-black/[0.12] dark:border-white/[0.14] bg-zinc-50/70 dark:bg-[#11141E] px-2.5 py-2 focus-within:border-[#881337]/60 dark:focus-within:border-rose-400/60 transition-colors">
              <input
                ref={fileInputRef}
                type="file"
                accept=".txt,.md,.markdown,.csv,.json,.js,.jsx,.ts,.tsx,.py,.sql,.html,.css,.xml,.yaml,.yml"
                onChange={handleAttachmentChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Attach text or code file for context"
                aria-label="Attach text or code file"
                className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 transition-colors cursor-pointer"
              >
                <Paperclip className="w-4 h-4" aria-hidden="true" />
              </button>

              <textarea
                ref={textareaRef}
                rows={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleComposerKeyDown}
                placeholder={`Ask ONEWALL Assistant (${activeModeMeta.shortLabel})...`}
                aria-label="Message AI Assistant"
                className="flex-1 min-w-0 resize-none bg-transparent py-1.5 text-[14.5px] leading-relaxed text-[#1C1014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none max-h-[180px]"
              />

              {isSending ? (
                <button
                  type="button"
                  onClick={handleStopGeneration}
                  aria-label="Stop generating"
                  title="Stop generating"
                  className="w-9 h-9 rounded-xl bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void submitPrompt(draft)}
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  title="Send message"
                  className="w-9 h-9 rounded-xl bg-[#881337] hover:bg-[#6D102A] disabled:bg-black/[0.10] dark:disabled:bg-white/[0.10] text-white disabled:text-[#6B5058] dark:disabled:text-zinc-500 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Send className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            <p className="text-center text-[11.5px] text-[#6B5058] dark:text-zinc-400">
              AI responses can be inaccurate. Double-check important coursework details.
            </p>
          </div>
        </footer>
      </section>
    </div>
  );
}
