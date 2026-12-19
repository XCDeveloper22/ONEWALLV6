import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  BookOpen,
  Check,
  ChevronDown,
  Code2,
  Copy,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Loader2,
  MessageSquare,
  Mic,
  MicOff,
  PanelLeft,
  Paperclip,
  Pencil,
  PenLine,
  Presentation,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Sparkles,
  Square,
  SquarePen,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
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
import {
  type AttachmentDisplayKind,
  FILE_INPUT_ACCEPT,
  MAX_ATTACHMENTS_PER_MESSAGE,
  type PersistedAttachmentMeta,
  type ProcessedAttachment,
  formatFileSize,
  processAssistantFile,
} from '../services/aiFileProcessor';
import { AiMarkdownContent } from './AiMarkdownContent';
import { OnewallAiLogo } from './OnewallAiLogo';
import { PhotoEnhanceModal } from './PhotoEnhanceModal';

interface AiAssistantViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  onBackToThreads?: () => void;
  embeddedInMessages?: boolean;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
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
    description: 'Ask anything about classes, schedules, ideas, or campus life.',
    icon: MessageSquare,
  },
  {
    id: 'study',
    label: 'Study Tutor',
    shortLabel: 'Study',
    description: 'Step-by-step explanations, comparison tables, and practice quizzes.',
    icon: BookOpen,
  },
  {
    id: 'writing',
    label: 'Writing Help',
    shortLabel: 'Writing',
    description: 'Outlines, edits, essays, emails, and polished drafts.',
    icon: PenLine,
  },
  {
    id: 'code',
    label: 'Code Helper',
    shortLabel: 'Code',
    description: 'Debugging, clean snippets, SQL design, and walkthroughs.',
    icon: Code2,
  },
];

const STARTER_PROMPTS: Record<AssistantMode, Array<{ title: string; prompt: string; icon: typeof MessageSquare }>> = {
  general: [
    {
      title: 'Plan a study week',
      prompt: 'Help me plan a realistic weekly schedule balancing 5 classes, review sessions, and rest.',
      icon: MessageSquare,
    },
    {
      title: 'Kick off a group project',
      prompt: 'Give me a simple checklist to kick off a 4-person college group project and divide tasks fairly.',
      icon: FileText,
    },
    {
      title: 'Draft an event post',
      prompt: 'Write a short, friendly ONEWALL feed announcement for our campus study night this Friday at 6 PM.',
      icon: PenLine,
    },
    {
      title: 'Compare note methods',
      prompt: 'Compare Cornell notes, outlining, and active recall in a concise table so I can pick one for finals.',
      icon: BookOpen,
    },
  ],
  study: [
    {
      title: 'Compare mitosis vs meiosis',
      prompt: 'Explain the difference between mitosis and meiosis using a simple comparison table and memory tips.',
      icon: BookOpen,
    },
    {
      title: 'Quiz me for an exam',
      prompt: 'Create a 5-question multiple-choice quiz on supply and demand, then put the answer key at the bottom.',
      icon: MessageSquare,
    },
    {
      title: 'Summarize lecture notes',
      prompt: 'I am going to paste my lecture notes. Turn them into key takeaways, definitions, and 3 likely exam questions.',
      icon: FileText,
    },
    {
      title: 'Explain compound interest',
      prompt: 'Walk me through compound interest step by step with one realistic student savings example.',
      icon: PenLine,
    },
  ],
  writing: [
    {
      title: 'Outline a research paper',
      prompt: 'Create a clean outline for a 1,500-word paper about how sleep schedules affect student focus.',
      icon: FileText,
    },
    {
      title: 'Email a professor',
      prompt: 'Draft a concise, respectful email asking my professor to clarify the deadline and rubric for our lab report.',
      icon: MessageSquare,
    },
    {
      title: 'Polish my paragraph',
      prompt: 'Help me tighten and clarify a paragraph I will paste next while keeping my own natural voice.',
      icon: PenLine,
    },
    {
      title: 'Strong presentation hooks',
      prompt: 'Give me 3 strong opening hooks for a 5-minute class presentation on renewable energy.',
      icon: BookOpen,
    },
  ],
  code: [
    {
      title: 'Debug a React error',
      prompt: 'Explain the most common causes of "TypeError: Cannot read properties of undefined" in React and how to fix each one cleanly.',
      icon: Code2,
    },
    {
      title: 'Review my function',
      prompt: 'I will paste a TypeScript function next. Point out any edge cases, bugs, or cleaner ways to write it.',
      icon: FileText,
    },
    {
      title: 'Explain async / await',
      prompt: 'Explain async/await and Promise.all in JavaScript using a short practical example.',
      icon: BookOpen,
    },
    {
      title: 'Design a SQL table',
      prompt: 'Design a clean PostgreSQL schema for a student task tracker with courses, assignments, and due dates.',
      icon: MessageSquare,
    },
  ],
};

function getAttachmentStyle(kind: AttachmentDisplayKind): {
  label: string;
  icon: typeof FileText;
  badgeClass: string;
} {
  switch (kind) {
    case 'pdf':
      return {
        label: 'PDF',
        icon: FileText,
        badgeClass: 'bg-rose-600/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
      };
    case 'pptx':
      return {
        label: 'PPTX',
        icon: Presentation,
        badgeClass: 'bg-amber-600/12 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
      };
    case 'docx':
      return {
        label: 'DOCX',
        icon: FileText,
        badgeClass: 'bg-blue-600/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300',
      };
    case 'xlsx':
      return {
        label: 'XLSX',
        icon: FileSpreadsheet,
        badgeClass: 'bg-emerald-600/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
      };
    case 'image':
      return {
        label: 'IMG',
        icon: ImageIcon,
        badgeClass: 'bg-violet-600/12 text-violet-700 dark:bg-violet-500/20 dark:text-violet-300',
      };
    default:
      return {
        label: 'FILE',
        icon: FileText,
        badgeClass: 'bg-black/[0.06] text-[#4A353C] dark:bg-white/[0.10] dark:text-zinc-300',
      };
  }
}

type DateGroupLabel = 'Today' | 'Yesterday' | 'Previous 7 days' | 'Older';

function getDateGroupLabel(iso: string): DateGroupLabel {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Older';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfYesterday = startOfToday - 86_400_000;
  const startOf7Days = startOfToday - 6 * 86_400_000;
  if (ts >= startOfToday) return 'Today';
  if (ts >= startOfYesterday) return 'Yesterday';
  if (ts >= startOf7Days) return 'Previous 7 days';
  return 'Older';
}

function groupConversationsByDate(
  items: AssistantConversation[],
): Array<{ label: DateGroupLabel; items: AssistantConversation[] }> {
  const order: DateGroupLabel[] = ['Today', 'Yesterday', 'Previous 7 days', 'Older'];
  const buckets = new Map<DateGroupLabel, AssistantConversation[]>();
  for (const label of order) buckets.set(label, []);
  for (const conv of items) {
    const label = getDateGroupLabel(conv.updatedAt);
    buckets.get(label)?.push(conv);
  }
  return order
    .map((label) => ({ label, items: buckets.get(label) ?? [] }))
    .filter((group) => group.items.length > 0);
}

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' Code block omitted. ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/[|]/g, ', ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function AiAssistantView({
  user,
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
  const [isModeMenuOpen, setIsModeMenuOpen] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);
  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [attachments, setAttachments] = useState<ProcessedAttachment[]>([]);
  const [isParsingFiles, setIsParsingFiles] = useState(false);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [enhancingTarget, setEnhancingTarget] = useState<{
    attachmentId: string | null;
    name: string;
    url: string;
  } | null>(null);
  const [isWaitingResponse, setIsWaitingResponse] = useState(false);
  const [streamingState, setStreamingState] = useState<{
    convId: string;
    msgId: string;
    fullText: string;
    visibleLen: number;
    mode: AssistantMode;
    createdAt: string;
  } | null>(null);
  const [errorState, setErrorState] = useState<{
    message: string;
    needsEdgeDeploy: boolean;
  } | null>(null);
  const [copiedMessageId, setCopiedMessageId] = useState<string | null>(null);
  const [copiedDeployCmd, setCopiedDeployCmd] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const enhancePickerRef = useRef<HTMLInputElement | null>(null);
  const modeMenuRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const stickToBottomRef = useRef(true);
  const speechSupported = useMemo(() => getSpeechRecognitionCtor() !== null, []);
  const ttsSupported = typeof window !== 'undefined' && 'speechSynthesis' in window;

  const isBusy = isWaitingResponse || streamingState !== null;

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

  // Close mode menu on outside click or Escape
  useEffect(() => {
    if (!isModeMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (modeMenuRef.current && !modeMenuRef.current.contains(e.target as Node)) {
        setIsModeMenuOpen(false);
      }
    };
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setIsModeMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isModeMenuOpen]);

  // Auto-grow composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [draft, activeConversation?.messages.length]);

  // Smooth progressive text reveal when an assistant reply arrives
  useEffect(() => {
    if (!streamingState) return;
    const { convId, msgId, fullText, visibleLen, mode: replyMode, createdAt } = streamingState;
    if (visibleLen >= fullText.length) {
      const assistantMsg: AssistantMessage = {
        id: msgId,
        role: 'assistant',
        content: fullText,
        createdAt,
        mode: replyMode,
      };
      setConversations((prev) =>
        prev
          .map((c) =>
            c.id === convId
              ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: createdAt }
              : c,
          )
          .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)),
      );
      setStreamingState(null);
      return;
    }

    const step = Math.max(6, Math.ceil(fullText.length / 55));
    const timer = window.setTimeout(() => {
      setStreamingState((prev) => {
        if (!prev || prev.msgId !== msgId) return prev;
        let nextLen = Math.min(prev.fullText.length, prev.visibleLen + step);
        // Snap forward to next whitespace so words don't flicker mid-word
        const spaceIdx = prev.fullText.indexOf(' ', nextLen);
        if (spaceIdx !== -1 && spaceIdx - nextLen <= 10) {
          nextLen = spaceIdx + 1;
        }
        return { ...prev, visibleLen: nextLen };
      });
    }, 18);
    streamTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      streamTimerRef.current = null;
    };
  }, [streamingState]);

  // Auto-scroll smoothly when near bottom
  useEffect(() => {
    if (stickToBottomRef.current) {
      messagesEndRef.current?.scrollIntoView({ behavior: streamingState ? 'auto' : 'smooth', block: 'end' });
    }
  }, [activeConversation?.messages.length, isWaitingResponse, streamingState?.visibleLen]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (streamTimerRef.current !== null) window.clearTimeout(streamTimerRef.current);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  function handleThreadScroll() {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    stickToBottomRef.current = distanceFromBottom < 110;
    setShowScrollBottom(distanceFromBottom > 160);
  }

  function scrollToBottom() {
    stickToBottomRef.current = true;
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    setShowScrollBottom(false);
  }

  function commitPartialStream() {
    if (!streamingState) return;
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const partialText = streamingState.fullText.slice(0, Math.max(1, streamingState.visibleLen)).trim();
    const { convId, msgId, mode: replyMode, createdAt } = streamingState;
    setStreamingState(null);
    if (partialText) {
      const assistantMsg: AssistantMessage = {
        id: msgId,
        role: 'assistant',
        content: partialText,
        createdAt,
        mode: replyMode,
      };
      setConversations((prev) =>
        prev.map((c) =>
          c.id === convId
            ? { ...c, messages: [...c.messages, assistantMsg], updatedAt: createdAt }
            : c,
        ),
      );
    }
  }

  const filteredConversations = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q)),
    );
  }, [conversations, searchTerm]);

  const groupedConversations = useMemo(
    () => groupConversationsByDate(filteredConversations),
    [filteredConversations],
  );

  const activeModeMeta = MODE_OPTIONS.find((m) => m.id === mode) ?? MODE_OPTIONS[0];
  const starters = STARTER_PROMPTS[mode];

  function stopSpeech() {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }

  function handleStartNewChat() {
    commitPartialStream();
    abortRef.current?.abort();
    stopSpeech();
    setIsWaitingResponse(false);
    setActiveId(null);
    setDraft('');
    setAttachments([]);
    setAttachmentError(null);
    setErrorState(null);
    setEditingMsgId(null);
    setIsSidebarOpen(false);
    setIsModeMenuOpen(false);
    stickToBottomRef.current = true;
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }

  function handleSelectConversation(convId: string) {
    if (convId === activeId) {
      setIsSidebarOpen(false);
      return;
    }
    commitPartialStream();
    abortRef.current?.abort();
    stopSpeech();
    setIsWaitingResponse(false);
    setActiveId(convId);
    setErrorState(null);
    setEditingMsgId(null);
    setRenamingConvId(null);
    setIsSidebarOpen(false);
    stickToBottomRef.current = true;
    window.setTimeout(() => {
      messagesEndRef.current?.scrollIntoView({ behavior: 'auto', block: 'end' });
    }, 30);
  }

  function handleDeleteConversation(convId: string) {
    if (streamingState?.convId === convId) setStreamingState(null);
    setConversations((prev) => {
      const next = prev.filter((c) => c.id !== convId);
      if (activeId === convId) {
        setActiveId(next[0]?.id ?? null);
      }
      return next;
    });
  }

  function handleBeginRename(conv: AssistantConversation) {
    setRenamingConvId(conv.id);
    setRenameDraft(conv.title);
  }

  function handleCommitRename() {
    if (!renamingConvId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      setConversations((prev) =>
        prev.map((c) => (c.id === renamingConvId ? { ...c, title: trimmed.slice(0, 64) } : c)),
      );
    }
    setRenamingConvId(null);
    setRenameDraft('');
  }

  function handleConfirmClearAll() {
    abortRef.current?.abort();
    setStreamingState(null);
    stopSpeech();
    setIsWaitingResponse(false);
    setConversations([]);
    setActiveId(null);
    setConfirmClearAll(false);
    setErrorState(null);
    clearAssistantConversations(user.id);
  }

  function handleModeChange(nextMode: AssistantMode) {
    setMode(nextMode);
    setIsModeMenuOpen(false);
    if (activeConversation) {
      setConversations((prev) =>
        prev.map((c) => (c.id === activeConversation.id ? { ...c, mode: nextMode } : c)),
      );
    }
  }

  async function addIncomingFiles(fileList: File[]) {
    if (fileList.length === 0) return;
    setAttachmentError(null);

    const remainingSlots = MAX_ATTACHMENTS_PER_MESSAGE - attachments.length;
    if (remainingSlots <= 0) {
      setAttachmentError(`You can attach up to ${MAX_ATTACHMENTS_PER_MESSAGE} files per message.`);
      return;
    }

    const toProcess = fileList.slice(0, remainingSlots);
    const errors: string[] = [];
    if (fileList.length > remainingSlots) {
      errors.push(`Only ${MAX_ATTACHMENTS_PER_MESSAGE} files can be attached per message.`);
    }

    setIsParsingFiles(true);
    const parsed: ProcessedAttachment[] = [];
    for (const file of toProcess) {
      try {
        const result = await processAssistantFile(file);
        parsed.push(result);
      } catch (err) {
        errors.push(err instanceof Error ? err.message : `Could not read ${file.name}.`);
      }
    }
    setIsParsingFiles(false);

    if (parsed.length > 0) {
      setAttachments((prev) => [...prev, ...parsed].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
    }
    if (errors.length > 0) {
      setAttachmentError(errors[0]);
    }
  }

  function handleAttachmentChange(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files ? Array.from(event.target.files) : [];
    event.target.value = '';
    void addIncomingFiles(files);
  }

  function handleRemoveAttachment(attId: string) {
    setAttachments((prev) => prev.filter((item) => item.id !== attId));
    setAttachmentError(null);
  }

  async function handleEnhancePickerChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setAttachmentError(null);
    setIsParsingFiles(true);
    try {
      const processed = await processAssistantFile(file);
      if (processed.displayKind !== 'image' || !processed.previewUrl) {
        setAttachmentError('Choose a photo (PNG, JPG, WebP, GIF, BMP, or AVIF) to enhance.');
        return;
      }
      setEnhancingTarget({
        attachmentId: null,
        name: processed.name,
        url: processed.previewUrl,
      });
    } catch (err) {
      setAttachmentError(err instanceof Error ? err.message : 'Could not open that photo.');
    } finally {
      setIsParsingFiles(false);
    }
  }

  function handleApplyEnhancedPhoto(result: {
    name: string;
    dataUrl: string;
    base64: string;
    sizeBytes: number;
  }) {
    const targetId = enhancingTarget?.attachmentId ?? null;
    setEnhancingTarget(null);
    const enhancedAttachment: ProcessedAttachment = {
      id: targetId ?? createMessageId(),
      name: result.name,
      displayKind: 'image',
      detail: `${formatFileSize(result.sizeBytes)} · enhanced`,
      previewUrl: result.dataUrl,
      inline: {
        name: result.name,
        mimeType: 'image/png',
        kind: 'image',
        base64: result.base64,
      },
    };
    setAttachments((prev) => {
      if (targetId && prev.some((item) => item.id === targetId)) {
        return prev.map((item) => (item.id === targetId ? enhancedAttachment : item));
      }
      return [...prev, enhancedAttachment].slice(0, MAX_ATTACHMENTS_PER_MESSAGE);
    });
    window.setTimeout(() => textareaRef.current?.focus(), 40);
  }

  function handleComposerPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const items = event.clipboardData?.items;
    if (!items) return;
    const files: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      if (items[i].kind === 'file') {
        const f = items[i].getAsFile();
        if (f) files.push(f);
      }
    }
    if (files.length > 0) {
      event.preventDefault();
      void addIncomingFiles(files);
    }
  }

  function handleDragOverPane(event: DragEvent<HTMLElement>) {
    if (!event.dataTransfer?.types?.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDraggingFiles) setIsDraggingFiles(true);
  }

  function handleDragLeavePane(event: DragEvent<HTMLElement>) {
    const related = event.relatedTarget as Node | null;
    if (!related || !event.currentTarget.contains(related)) {
      setIsDraggingFiles(false);
    }
  }

  function handleDropPane(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setIsDraggingFiles(false);
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length > 0) {
      void addIncomingFiles(files);
    }
  }

  function handleToggleDictation() {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) return;
    const recognition = new Ctor();
    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      let appended = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        if (event.results[i].isFinal) {
          appended += `${event.results[i][0]?.transcript ?? ''} `;
        }
      }
      if (appended.trim()) {
        setDraft((prev) => (prev.trim() ? `${prev.trimEnd()} ${appended.trim()}` : appended.trim()));
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
    };
    recognition.onend = () => {
      setIsListening(false);
    };
    recognitionRef.current = recognition;
    try {
      recognition.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
    }
  }

  async function submitPrompt(
    rawText: string,
    options?: { retryExistingConvId?: string; baseMessages?: AssistantMessage[] },
  ) {
    const currentAttachments = options?.baseMessages ? [] : attachments;
    const trimmed =
      rawText.trim() ||
      (currentAttachments.length > 0
        ? currentAttachments.length === 1
          ? `Please summarize and explain the key points in "${currentAttachments[0].name}".`
          : 'Please summarize and explain the key points from the attached files.'
        : '');
    if (!trimmed || isBusy || isParsingFiles) return;

    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
    }
    stopSpeech();
    setErrorState(null);
    setAttachmentError(null);
    stickToBottomRef.current = true;
    const nowIso = new Date().toISOString();
    const inlinePayloads = currentAttachments
      .map((a) => a.inline)
      .filter((x): x is NonNullable<ProcessedAttachment['inline']> => Boolean(x));
    const combinedTextContext = currentAttachments
      .map((a) => a.textContext)
      .filter((x): x is string => Boolean(x))
      .join('\n\n---\n\n');
    const persistedMeta: PersistedAttachmentMeta[] = currentAttachments.map((a) => ({
      name: a.name,
      kind: a.displayKind,
      detail: a.detail,
    }));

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
        ...(persistedMeta.length > 0 ? { attachments: persistedMeta } : {}),
      };

      const titleSeed =
        rawText.trim() || (currentAttachments[0] ? currentAttachments[0].name : trimmed);

      if (!targetConvId) {
        targetConvId = createConversationId();
        const newConv: AssistantConversation = {
          id: targetConvId,
          title: deriveConversationTitle(titleSeed),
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
                  title: c.messages.length === 0 ? deriveConversationTitle(titleSeed) : c.title,
                  messages: updatedHistory,
                  updatedAt: nowIso,
                }
              : c,
          );
          return next.sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
        });
      }

      setDraft('');
      setAttachments([]);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setIsWaitingResponse(true);

    try {
      const result = await sendAssistantMessage({
        messages: updatedHistory.map((m) => ({ role: m.role, content: m.content })),
        mode,
        contextText: combinedTextContext || undefined,
        attachments: inlinePayloads.length > 0 ? inlinePayloads : undefined,
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      const replyCreatedAt = new Date().toISOString();
      const msgId = createMessageId();
      setIsWaitingResponse(false);
      setStreamingState({
        convId: targetConvId,
        msgId,
        fullText: result.reply,
        visibleLen: Math.min(result.reply.length, 10),
        mode,
        createdAt: replyCreatedAt,
      });
    } catch (err) {
      setIsWaitingResponse(false);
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
    }
  }

  function handleStopGeneration() {
    if (streamingState) {
      commitPartialStream();
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setIsWaitingResponse(false);
  }

  function handleRegenerateLast() {
    if (!activeConversation || isBusy) return;
    const msgs = [...activeConversation.messages];
    if (msgs.length === 0) return;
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

  function handleBeginEditUserMsg(msg: AssistantMessage) {
    if (isBusy) return;
    setEditingMsgId(msg.id);
    setEditDraft(msg.content);
  }

  function handleSaveEditUserMsg(msgIndex: number) {
    if (!activeConversation || isBusy) return;
    const trimmed = editDraft.trim();
    if (!trimmed) return;
    const targetMsg = activeConversation.messages[msgIndex];
    if (!targetMsg) return;

    const updatedMsg: AssistantMessage = {
      ...targetMsg,
      content: trimmed,
      createdAt: new Date().toISOString(),
    };
    const truncatedHistory = [...activeConversation.messages.slice(0, msgIndex), updatedMsg];
    setEditingMsgId(null);
    setEditDraft('');
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              title: msgIndex === 0 ? deriveConversationTitle(trimmed) : c.title,
              messages: truncatedHistory,
              updatedAt: updatedMsg.createdAt,
            }
          : c,
      ),
    );
    void submitPrompt(trimmed, {
      retryExistingConvId: activeConversation.id,
      baseMessages: truncatedHistory,
    });
  }

  function handleToggleFeedback(msgId: string, nextValue: 'up' | 'down') {
    if (!activeConversation) return;
    setConversations((prev) =>
      prev.map((c) =>
        c.id === activeConversation.id
          ? {
              ...c,
              messages: c.messages.map((m) =>
                m.id === msgId
                  ? { ...m, feedback: m.feedback === nextValue ? undefined : nextValue }
                  : m,
              ),
            }
          : c,
      ),
    );
  }

  function handleToggleSpeak(msg: AssistantMessage) {
    if (!ttsSupported) return;
    if (speakingMessageId === msg.id) {
      stopSpeech();
      return;
    }
    stopSpeech();
    const utterance = new SpeechSynthesisUtterance(stripMarkdownForSpeech(msg.content));
    utterance.rate = 1.02;
    utterance.onend = () => setSpeakingMessageId(null);
    utterance.onerror = () => setSpeakingMessageId(null);
    setSpeakingMessageId(msg.id);
    window.speechSynthesis.speak(utterance);
  }

  function handleRetryAfterError() {
    if (!activeConversation || isBusy) return;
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

  const visibleMessages = activeConversation?.messages ?? [];
  const activeStreamText =
    streamingState && streamingState.convId === activeId
      ? streamingState.fullText.slice(0, streamingState.visibleLen)
      : null;

  const canSend = (Boolean(draft.trim()) || attachments.length > 0) && !isParsingFiles;

  const hasImageAttachment = attachments.some((a) => a.displayKind === 'image' && Boolean(a.previewUrl));
  const firstImageAttachment = attachments.find((a) => a.displayKind === 'image' && Boolean(a.previewUrl)) ?? null;
  const hasDocAttachment = attachments.some((a) => a.displayKind !== 'image');

  const composerElement = (
    <div className="w-full max-w-[740px] mx-auto space-y-2">
      <input
        ref={enhancePickerRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,image/avif"
        onChange={(e) => void handleEnhancePickerChange(e)}
        className="hidden"
      />
      {(attachments.length > 0 || isParsingFiles || attachmentError) && (
        <div className="space-y-2 px-1">
          <div className="flex flex-wrap items-center gap-2">
            {attachments.map((att) => {
              const style = getAttachmentStyle(att.displayKind);
              const Icon = style.icon;
              return (
                <div
                  key={att.id}
                  className="group/chip inline-flex items-center gap-2 pl-2 pr-1.5 py-1.5 rounded-2xl border border-black/[0.09] dark:border-white/[0.12] bg-[#F7F5F6] dark:bg-[#1E2028] text-[#22171B] dark:text-zinc-200 max-w-[290px]"
                >
                  {att.previewUrl ? (
                    <img
                      src={att.previewUrl}
                      alt={att.name}
                      className="w-8 h-8 rounded-lg object-cover shrink-0 border border-black/[0.08] dark:border-white/[0.10]"
                    />
                  ) : (
                    <span
                      className={`w-8 h-8 rounded-lg inline-flex items-center justify-center shrink-0 ${style.badgeClass}`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                  )}
                  <div className="min-w-0 leading-tight">
                    <p className="text-[12.5px] font-medium truncate">{att.name}</p>
                    <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                      {style.label} · {att.detail}
                    </p>
                  </div>
                  {att.displayKind === 'image' && att.previewUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEnhancingTarget({
                          attachmentId: att.id,
                          name: att.name,
                          url: att.previewUrl!,
                        })
                      }
                      title="Enhance photo"
                      aria-label={`Enhance ${att.name}`}
                      className="w-7 h-7 rounded-full inline-flex items-center justify-center text-[#881337] dark:text-rose-300 hover:bg-[#881337]/10 dark:hover:bg-rose-500/20 shrink-0 cursor-pointer"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    aria-label={`Remove ${att.name}`}
                    className="w-6 h-6 rounded-full inline-flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.10] shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
            {isParsingFiles && (
              <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl border border-black/[0.09] dark:border-white/[0.12] bg-[#F7F5F6] dark:bg-[#1E2028] text-[12px] text-[#5C434B] dark:text-zinc-300">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#881337] dark:text-rose-300" aria-hidden="true" />
                <span>Reading file...</span>
              </span>
            )}
            {attachmentError && (
              <span className="text-[12px] font-medium text-rose-700 dark:text-rose-300">
                {attachmentError}
              </span>
            )}
          </div>

          {/* One-click smart actions for attached files and photos */}
          {attachments.length > 0 && !isBusy && (
            <div className="flex flex-wrap items-center gap-1.5">
              {hasDocAttachment && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void submitPrompt(
                        'Summarize the attached file(s) clearly with an executive overview, key points, and any important terms, dates, or numbers.',
                      )
                    }
                    className="h-7 px-2.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] hover:bg-[#F4F2F3] dark:hover:bg-[#252832] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Summarize file
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void submitPrompt(
                        'Extract the most important takeaways and action items from the attached file(s) as concise bullet points.',
                      )
                    }
                    className="h-7 px-2.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] hover:bg-[#F4F2F3] dark:hover:bg-[#252832] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Key takeaways
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void submitPrompt(
                        'Create a 5-question multiple-choice quiz based on the attached file(s), with an answer key at the bottom.',
                      )
                    }
                    className="h-7 px-2.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] hover:bg-[#F4F2F3] dark:hover:bg-[#252832] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Quiz me
                  </button>
                </>
              )}
              {hasImageAttachment && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      void submitPrompt(
                        'Describe this photo in detail and summarize everything important shown in it.',
                      )
                    }
                    className="h-7 px-2.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] hover:bg-[#F4F2F3] dark:hover:bg-[#252832] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Describe photo
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      void submitPrompt(
                        'Read and transcribe all text visible in this photo, then provide a clean summary of its key points.',
                      )
                    }
                    className="h-7 px-2.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] hover:bg-[#F4F2F3] dark:hover:bg-[#252832] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 cursor-pointer whitespace-nowrap"
                  >
                    Read text / Summarize
                  </button>
                  {firstImageAttachment?.previewUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEnhancingTarget({
                          attachmentId: firstImageAttachment.id,
                          name: firstImageAttachment.name,
                          url: firstImageAttachment.previewUrl!,
                        })
                      }
                      className="h-7 px-2.5 rounded-full border border-[#881337]/30 dark:border-rose-400/35 bg-[#881337]/[0.07] dark:bg-rose-500/15 hover:bg-[#881337]/[0.13] dark:hover:bg-rose-500/25 text-[12px] font-medium text-[#881337] dark:text-rose-200 inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Sparkles className="w-3 h-3" aria-hidden="true" />
                      <span>Enhance photo</span>
                    </button>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-[26px] border border-black/[0.11] dark:border-white/[0.13] bg-[#F7F5F6] dark:bg-[#1B1D24] px-3 py-2.5 shadow-[0_2px_12px_rgba(0,0,0,0.04)] dark:shadow-[0_2px_16px_rgba(0,0,0,0.28)] focus-within:border-black/[0.22] dark:focus-within:border-white/[0.26] transition-colors">
        <div className="flex items-end gap-2">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept={FILE_INPUT_ACCEPT}
            onChange={handleAttachmentChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Attach PDF, PowerPoint (.pptx), Word, Excel, image, or text file"
            aria-label="Attach PDF, PPTX, DOCX, XLSX, image, or text file"
            className="w-9 h-9 rounded-full inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.10] shrink-0 transition-colors cursor-pointer"
          >
            <Paperclip className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>

          <textarea
            ref={textareaRef}
            rows={1}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={handleComposerKeyDown}
            onPaste={handleComposerPaste}
            placeholder={
              attachments.length > 0
                ? 'Ask something about these files...'
                : 'Message ONEWALL Assistant'
            }
            aria-label="Message ONEWALL Assistant"
            className="flex-1 min-w-0 resize-none bg-transparent py-1.5 text-[15px] leading-[1.55] text-[#181014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none max-h-[200px]"
          />

          {speechSupported && (
            <button
              type="button"
              onClick={handleToggleDictation}
              title={isListening ? 'Stop voice input' : 'Voice input'}
              aria-label={isListening ? 'Stop voice input' : 'Voice input'}
              className={`w-9 h-9 rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                isListening
                  ? 'bg-[#881337] text-white'
                  : 'text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.10]'
              }`}
            >
              {isListening ? (
                <MicOff className="w-[18px] h-[18px]" aria-hidden="true" />
              ) : (
                <Mic className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          )}

          {isBusy ? (
            <button
              type="button"
              onClick={handleStopGeneration}
              aria-label="Stop generating"
              title="Stop generating"
              className="w-9 h-9 rounded-full bg-[#181014] dark:bg-zinc-100 text-white dark:text-zinc-900 inline-flex items-center justify-center shrink-0 hover:opacity-90 transition-opacity cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void submitPrompt(draft)}
              disabled={!canSend}
              aria-label="Send message"
              title="Send message"
              className="w-9 h-9 rounded-full bg-[#181014] dark:bg-white text-white dark:text-[#181014] disabled:bg-black/[0.10] dark:disabled:bg-white/[0.12] disabled:text-[#6B5058] dark:disabled:text-zinc-500 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
            >
              <ArrowUp className="w-[18px] h-[18px] stroke-[2.2]" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  const sidebarContent = (
    <div className="flex flex-col h-full min-h-0">
      <div className="p-3 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={handleStartNewChat}
            className="flex-1 h-9 px-3 rounded-xl hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#181014] dark:text-zinc-100 text-[13.5px] font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
          >
            <SquarePen className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>New chat</span>
          </button>
          <button
            type="button"
            onClick={() => setIsSidebarOpen(false)}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer shrink-0"
            aria-label="Close chat history"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {conversations.length > 0 && (
          <div className="relative px-1">
            <Search
              className="w-3.5 h-3.5 text-[#6B5058] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search chats..."
              aria-label="Search chats"
              className="w-full h-9 pl-8 pr-3 rounded-xl bg-black/[0.04] dark:bg-white/[0.06] text-[13px] text-[#181014] dark:text-zinc-100 placeholder:text-[#6B5058] dark:placeholder:text-zinc-400 focus:outline-none focus:ring-1 focus:ring-black/[0.18] dark:focus:ring-white/[0.22]"
            />
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 pb-3 space-y-4">
        {groupedConversations.length === 0 ? (
          <p className="px-3 py-8 text-center text-[13px] text-[#6B5058] dark:text-zinc-400">
            {conversations.length === 0
              ? 'Your chats will show up here.'
              : 'No chats match your search.'}
          </p>
        ) : (
          groupedConversations.map((group) => (
            <div key={group.label} className="space-y-0.5">
              <p className="px-2.5 pb-1 text-[11.5px] font-medium text-[#6B5058] dark:text-zinc-400">
                {group.label}
              </p>
              {group.items.map((conv) => {
                const isSelected = conv.id === activeId;
                const isRenaming = renamingConvId === conv.id;
                return (
                  <div
                    key={conv.id}
                    className={`group flex items-center gap-1 rounded-xl px-2.5 py-2 transition-colors ${
                      isSelected
                        ? 'bg-black/[0.07] dark:bg-white/[0.10] text-[#181014] dark:text-zinc-50'
                        : 'text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    {isRenaming ? (
                      <input
                        type="text"
                        autoFocus
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleCommitRename();
                          if (e.key === 'Escape') {
                            setRenamingConvId(null);
                            setRenameDraft('');
                          }
                        }}
                        onBlur={handleCommitRename}
                        aria-label="Rename conversation"
                        className="flex-1 min-w-0 h-7 px-2 rounded-lg bg-white dark:bg-zinc-900 border border-black/[0.18] dark:border-white/[0.22] text-[13px] text-[#181014] dark:text-zinc-100 focus:outline-none"
                      />
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => handleSelectConversation(conv.id)}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <p className="text-[13.5px] truncate leading-snug">{conv.title}</p>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity shrink-0">
                          <button
                            type="button"
                            onClick={() => handleBeginRename(conv)}
                            aria-label={`Rename ${conv.title}`}
                            title="Rename"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-[#181014] dark:hover:text-zinc-100 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteConversation(conv.id)}
                            aria-label={`Delete ${conv.title}`}
                            title="Delete"
                            className="w-7 h-7 rounded-lg flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      {conversations.length > 0 && (
        <div className="p-2.5 border-t border-black/[0.07] dark:border-white/[0.09] shrink-0">
          {confirmClearAll ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleConfirmClearAll}
                className="flex-1 h-8 px-2.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-[12px] font-semibold cursor-pointer whitespace-nowrap"
              >
                Clear all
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
              className="w-full h-8 px-2.5 rounded-lg text-[12.5px] font-medium text-[#6B5058] dark:text-zinc-400 hover:text-rose-700 dark:hover:text-rose-300 hover:bg-rose-500/10 inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear chat history</span>
            </button>
          )}
        </div>
      )}
    </div>
  );

  const hasMessages = visibleMessages.length > 0 || activeStreamText !== null || isWaitingResponse;
  const mascotMood: 'idle' | 'thinking' | 'talking' = isWaitingResponse
    ? 'thinking'
    : activeStreamText !== null
      ? 'talking'
      : 'idle';

  return (
    <div className="relative flex flex-1 min-h-0 w-full overflow-hidden bg-white dark:bg-[#0F1014]">
      {/* Standalone Desktop History Sidebar */}
      {!embeddedInMessages && (
        <aside
          aria-label="Chat history"
          className="hidden lg:flex w-[260px] shrink-0 flex-col border-r border-black/[0.07] dark:border-white/[0.09] bg-[#F8F7F8] dark:bg-[#13141A]"
        >
          {sidebarContent}
        </aside>
      )}

      {/* Slide-out Chat History Drawer */}
      {isSidebarOpen && (
        <div className={`${embeddedInMessages ? '' : 'lg:hidden'} fixed inset-0 z-50 flex`}>
          <button
            type="button"
            aria-label="Close overlay"
            onClick={() => setIsSidebarOpen(false)}
            className="fixed inset-0 bg-black/45 backdrop-blur-[2px] cursor-pointer"
          />
          <aside
            aria-label="Chat history"
            className="relative z-10 w-[280px] max-w-[85vw] h-full bg-[#F8F7F8] dark:bg-[#13141A] border-r border-black/[0.09] dark:border-white/[0.10] shadow-2xl flex flex-col"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Chat Pane */}
      <section
        onDragOver={handleDragOverPane}
        onDragLeave={handleDragLeavePane}
        onDrop={handleDropPane}
        className="relative flex-1 min-w-0 min-h-0 flex flex-col"
      >
        {isDraggingFiles && (
          <div className="pointer-events-none absolute inset-3 z-40 rounded-3xl border-2 border-dashed border-[#881337]/60 dark:border-rose-400/60 bg-white/90 dark:bg-[#0F1014]/90 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-center p-6">
            <div className="w-12 h-12 rounded-2xl bg-[#881337]/10 dark:bg-rose-500/20 text-[#881337] dark:text-rose-300 inline-flex items-center justify-center">
              <Upload className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-[16px] font-semibold text-[#181014] dark:text-zinc-50">
              Drop files to attach
            </p>
            <p className="text-[13px] text-[#6B5058] dark:text-zinc-400">
              PDF, PowerPoint (.pptx), Word (.docx), Excel (.xlsx), images, or text
            </p>
          </div>
        )}
        {/* Clean Minimal ChatGPT Header */}
        <header className="shrink-0 h-[56px] px-3 sm:px-4 flex items-center justify-between gap-2 bg-white/95 dark:bg-[#0F1014]/95 backdrop-blur-md">
          <div className="flex items-center gap-1 min-w-0">
            {onBackToThreads && (
              <button
                type="button"
                onClick={onBackToThreads}
                aria-label="Back to messages"
                className="md:hidden w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer"
              >
                <ArrowLeft className="w-[18px] h-[18px]" aria-hidden="true" />
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsSidebarOpen(true)}
              aria-label="Open chat history"
              title="Chat history"
              className={`${embeddedInMessages ? '' : 'lg:hidden'} w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 cursor-pointer`}
            >
              <PanelLeft className="w-[18px] h-[18px]" aria-hidden="true" />
            </button>

            {/* Mode Dropdown (ChatGPT-style selector) */}
            <div ref={modeMenuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsModeMenuOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={isModeMenuOpen}
                className="h-10 pl-1.5 pr-2.5 rounded-xl inline-flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-[#181014] dark:text-zinc-50 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors whitespace-nowrap cursor-pointer"
              >
                <OnewallAiLogo
                  mood={mascotMood}
                  size="xs"
                  ariaLabel="ONEWALL AI logo"
                />
                <span>ONEWALL AI</span>
                <span className="text-[13.5px] font-normal text-[#6B5058] dark:text-zinc-400">
                  {activeModeMeta.shortLabel}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[#6B5058] dark:text-zinc-400 transition-transform ${
                    isModeMenuOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {isModeMenuOpen && (
                <div
                  role="menu"
                  aria-label="Choose assistant mode"
                  className="absolute left-0 top-full mt-1.5 z-40 w-[280px] rounded-2xl border border-black/[0.10] dark:border-white/[0.12] bg-white dark:bg-[#1B1D24] p-1.5 shadow-xl"
                >
                  {MODE_OPTIONS.map((opt) => {
                    const Icon = opt.icon;
                    const active = mode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={active}
                        onClick={() => handleModeChange(opt.id)}
                        className={`w-full px-3 py-2.5 rounded-xl flex items-start gap-2.5 text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-black/[0.05] dark:bg-white/[0.09]'
                            : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        <Icon
                          className="w-4 h-4 mt-0.5 shrink-0 text-[#5C434B] dark:text-zinc-300"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-[13.5px] font-semibold text-[#181014] dark:text-zinc-100 leading-tight">
                            {opt.label}
                          </p>
                          <p className="text-[12px] text-[#6B5058] dark:text-zinc-400 leading-snug mt-0.5">
                            {opt.description}
                          </p>
                        </div>
                        {active && (
                          <Check
                            className="w-4 h-4 mt-0.5 shrink-0 text-[#881337] dark:text-rose-300"
                            aria-hidden="true"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={handleStartNewChat}
            aria-label="New chat"
            title="New chat"
            className="w-9 h-9 rounded-xl inline-flex items-center justify-center text-[#2A1C21] dark:text-zinc-200 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] shrink-0 transition-colors cursor-pointer"
          >
            <SquarePen className="w-[18px] h-[18px]" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Content */}
        {!hasMessages ? (
          <div className="flex-1 min-h-0 overflow-y-auto flex flex-col justify-center px-4 sm:px-6 pb-10">
            <div className="w-full max-w-[740px] mx-auto space-y-6">
              <div className="flex flex-col items-center text-center space-y-3">
                <OnewallAiLogo
                  mood="idle"
                  size="lg"
                  interactive
                  ariaLabel="ONEWALL AI emblem"
                />
                <div className="space-y-1.5">
                  <h1 className="text-[26px] sm:text-[32px] font-semibold tracking-tight text-[#181014] dark:text-zinc-50 leading-tight [text-wrap:balance]">
                    What can I help with?
                  </h1>
                  <p className="text-[14px] text-[#6B5058] dark:text-zinc-400">
                    {activeModeMeta.description}
                  </p>
                </div>
              </div>

              {composerElement}

              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-9 px-3.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#171920] hover:bg-[#F7F5F6] dark:hover:bg-[#20232C] text-[13px] font-medium text-[#2A1C21] dark:text-zinc-200 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                  <span>Summarize file</span>
                </button>
                <button
                  type="button"
                  onClick={() => enhancePickerRef.current?.click()}
                  className="h-9 px-3.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#171920] hover:bg-[#F7F5F6] dark:hover:bg-[#20232C] text-[13px] font-medium text-[#2A1C21] dark:text-zinc-200 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                  <span>Enhance photo</span>
                </button>
                {starters.slice(0, 3).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.title}
                      type="button"
                      onClick={() => void submitPrompt(item.prompt)}
                      className="h-9 px-3.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-white dark:bg-[#171920] hover:bg-[#F7F5F6] dark:hover:bg-[#20232C] text-[13px] font-medium text-[#2A1C21] dark:text-zinc-200 inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Icon className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                      <span>{item.title}</span>
                    </button>
                  );
                })}
              </div>

              {errorState && (
                <div
                  role="alert"
                  className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] dark:bg-rose-500/[0.10] p-4 space-y-2.5"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertCircle className="w-4 h-4 text-rose-700 dark:text-rose-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <p className="text-[13.5px] font-medium text-rose-900 dark:text-rose-200">
                      {errorState.message}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={scrollContainerRef}
                onScroll={handleThreadScroll}
                className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pt-3 pb-8"
              >
              <div className="max-w-[740px] mx-auto space-y-7">
                {visibleMessages.map((msg, idx) => {
                  const isUser = msg.role === 'user';
                  const isLastAssistant =
                    !isUser && idx === visibleMessages.length - 1 && !streamingState;

                  if (isUser) {
                    const isEditing = editingMsgId === msg.id;
                    return (
                      <article key={msg.id} className="group flex flex-col items-end gap-1">
                        {isEditing ? (
                          <div className="w-full max-w-[88%] rounded-2xl border border-black/[0.14] dark:border-white/[0.18] bg-[#F7F5F6] dark:bg-[#1E2028] p-3 space-y-2.5">
                            <textarea
                              autoFocus
                              rows={Math.min(6, Math.max(2, editDraft.split('\n').length))}
                              value={editDraft}
                              onChange={(e) => setEditDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                                  handleSaveEditUserMsg(idx);
                                }
                                if (e.key === 'Escape') {
                                  setEditingMsgId(null);
                                  setEditDraft('');
                                }
                              }}
                              aria-label="Edit your message"
                              className="w-full resize-none bg-transparent text-[15px] leading-relaxed text-[#181014] dark:text-zinc-100 focus:outline-none"
                            />
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingMsgId(null);
                                  setEditDraft('');
                                }}
                                className="h-8 px-3 rounded-full text-[12.5px] font-medium text-[#4A353C] dark:text-zinc-300 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] cursor-pointer"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveEditUserMsg(idx)}
                                disabled={!editDraft.trim()}
                                className="h-8 px-3.5 rounded-full bg-[#181014] dark:bg-white text-white dark:text-[#181014] text-[12.5px] font-semibold disabled:opacity-40 cursor-pointer"
                              >
                                Send
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="max-w-[85%] sm:max-w-[75%] rounded-3xl bg-[#F2EFF0] dark:bg-[#23252F] text-[#181014] dark:text-zinc-100 px-4 py-2.5 text-[15px] leading-[1.6] whitespace-pre-wrap break-words space-y-2">
                              {((msg.attachments && msg.attachments.length > 0) ||
                                msg.attachmentName) && (
                                <div className="flex flex-wrap gap-1.5">
                                  {(
                                    msg.attachments ??
                                    (msg.attachmentName
                                      ? [{ name: msg.attachmentName, kind: 'text' as const }]
                                      : [])
                                  ).map((att, ai) => {
                                    const style = getAttachmentStyle(att.kind);
                                    const Icon = style.icon;
                                    return (
                                      <div
                                        key={`${att.name}-${ai}`}
                                        className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-white/80 dark:bg-black/25 border border-black/[0.07] dark:border-white/[0.09] text-[12px] max-w-[240px]"
                                      >
                                        <span
                                          className={`w-6 h-6 rounded-md inline-flex items-center justify-center shrink-0 ${style.badgeClass}`}
                                        >
                                          <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                                        </span>
                                        <div className="min-w-0 leading-tight">
                                          <p className="font-medium truncate">{att.name}</p>
                                          {att.detail && (
                                            <p className="text-[10.5px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                              {style.label} · {att.detail}
                                            </p>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              <div>{msg.content}</div>
                            </div>
                            <div className="flex items-center gap-1 pr-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                              <button
                                type="button"
                                onClick={() => void handleCopyMessage(msg)}
                                aria-label="Copy message"
                                title="Copy"
                                className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-[#181014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                              >
                                {copiedMessageId === msg.id ? (
                                  <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                              </button>
                              {!isBusy && (
                                <button
                                  type="button"
                                  onClick={() => handleBeginEditUserMsg(msg)}
                                  aria-label="Edit message"
                                  title="Edit"
                                  className="w-7 h-7 rounded-lg inline-flex items-center justify-center text-[#6B5058] dark:text-zinc-400 hover:text-[#181014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </article>
                    );
                  }

                  return (
                    <article key={msg.id} className="group flex flex-col gap-1">
                      <div className="min-w-0">
                        <AiMarkdownContent content={msg.content} />
                      </div>
                      <div className="flex items-center gap-0.5 pt-1 text-[#6B5058] dark:text-zinc-400">
                        <button
                          type="button"
                          onClick={() => void handleCopyMessage(msg)}
                          aria-label="Copy response"
                          title="Copy"
                          className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:text-[#181014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                        >
                          {copiedMessageId === msg.id ? (
                            <Check className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                          ) : (
                            <Copy className="w-4 h-4" aria-hidden="true" />
                          )}
                        </button>
                        {ttsSupported && (
                          <button
                            type="button"
                            onClick={() => handleToggleSpeak(msg)}
                            aria-label={speakingMessageId === msg.id ? 'Stop reading aloud' : 'Read aloud'}
                            title={speakingMessageId === msg.id ? 'Stop reading' : 'Read aloud'}
                            className={`w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer ${
                              speakingMessageId === msg.id
                                ? 'text-[#881337] dark:text-rose-300'
                                : 'hover:text-[#181014] dark:hover:text-zinc-100'
                            }`}
                          >
                            {speakingMessageId === msg.id ? (
                              <VolumeX className="w-4 h-4" aria-hidden="true" />
                            ) : (
                              <Volume2 className="w-4 h-4" aria-hidden="true" />
                            )}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleFeedback(msg.id, 'up')}
                          aria-label="Good response"
                          title="Good response"
                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer ${
                            msg.feedback === 'up'
                              ? 'text-[#181014] dark:text-zinc-100'
                              : 'hover:text-[#181014] dark:hover:text-zinc-100'
                          }`}
                        >
                          <ThumbsUp
                            className={`w-4 h-4 ${msg.feedback === 'up' ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFeedback(msg.id, 'down')}
                          aria-label="Bad response"
                          title="Bad response"
                          className={`w-8 h-8 rounded-lg inline-flex items-center justify-center hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer ${
                            msg.feedback === 'down'
                              ? 'text-[#181014] dark:text-zinc-100'
                              : 'hover:text-[#181014] dark:hover:text-zinc-100'
                          }`}
                        >
                          <ThumbsDown
                            className={`w-4 h-4 ${msg.feedback === 'down' ? 'fill-current' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                        {isLastAssistant && !isBusy && (
                          <button
                            type="button"
                            onClick={handleRegenerateLast}
                            aria-label="Regenerate response"
                            title="Regenerate"
                            className="w-8 h-8 rounded-lg inline-flex items-center justify-center hover:text-[#181014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}

                {activeStreamText !== null && (
                  <article className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-2">
                      <OnewallAiLogo
                        mood="talking"
                        size="xs"
                        ariaLabel="ONEWALL AI speaking"
                      />
                      <span className="text-[12px] font-medium text-[#6B5058] dark:text-zinc-400">
                        ONEWALL AI
                      </span>
                    </div>
                    <AiMarkdownContent content={activeStreamText} isStreaming />
                  </article>
                )}

                {isWaitingResponse && (
                  <div className="flex items-center gap-2.5 py-1.5" role="status" aria-live="polite">
                    <OnewallAiLogo
                      mood="thinking"
                      size="sm"
                      ariaLabel="ONEWALL AI thinking"
                    />
                    <span className="text-[13.5px] font-medium text-[#6B5058] dark:text-zinc-400">
                      Thinking...
                    </span>
                  </div>
                )}

                {errorState && (
                  <div
                    role="alert"
                    className="rounded-2xl border border-rose-500/30 bg-rose-500/[0.06] dark:bg-rose-500/[0.10] p-4 space-y-2.5"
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
                              Deploy the Supabase Edge Function once from your terminal:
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
                    {visibleMessages.length > 0 && (
                      <div className="pl-6">
                        <button
                          type="button"
                          onClick={handleRetryAfterError}
                          className="h-8 px-3 rounded-full border border-rose-600/30 dark:border-rose-400/35 text-[12.5px] font-semibold text-rose-800 dark:text-rose-200 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div ref={messagesEndRef} className="h-3" />
              </div>
            </div>

              {/* Scroll-to-bottom floating button */}
              {showScrollBottom && (
                <button
                  type="button"
                  onClick={scrollToBottom}
                  aria-label="Scroll to latest message"
                  className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 w-8 h-8 rounded-full border border-black/[0.12] dark:border-white/[0.15] bg-white dark:bg-[#23252F] text-[#2A1C21] dark:text-zinc-100 shadow-md inline-flex items-center justify-center hover:bg-zinc-50 dark:hover:bg-[#2B2E3A] transition-colors cursor-pointer"
                >
                  <ArrowDown className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {/* Floating Bottom Composer */}
            <footer className="shrink-0 px-3 sm:px-6 pt-2 pb-3 bg-gradient-to-t from-white via-white to-white/90 dark:from-[#0F1014] dark:via-[#0F1014] dark:to-[#0F1014]/90 space-y-1.5">
              {composerElement}
              <p className="text-center text-[11.5px] text-[#6B5058] dark:text-zinc-400">
                ONEWALL Assistant can make mistakes. Verify important details.
              </p>
            </footer>
          </>
        )}
      </section>

      {enhancingTarget && (
        <PhotoEnhanceModal
          imageName={enhancingTarget.name}
          imageUrl={enhancingTarget.url}
          onClose={() => setEnhancingTarget(null)}
          onApply={handleApplyEnhancedPhoto}
        />
      )}
    </div>
  );
}
