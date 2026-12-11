import {
  AlertCircle,
  Check,
  Copy,
  GraduationCap,
  Loader2,
  RotateCcw,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import aiAssistantEdgeSource from '../../supabase/functions/ai-assistant/index.ts?raw';
import {
  AiAssistantError,
  type AiChatTurn,
  OPENLINE_HIGH_DEMAND_MESSAGE,
  askOneWallAiAssistantStream,
} from '../services/aiAssistantService';

interface AiAssistantModalProps {
  isOpen: boolean;
  displayName: string;
  onClose: () => void;
  onOpenReviewer?: () => void;
}

interface UiMessage extends AiChatTurn {
  id: string;
}

const STARTER_PROMPTS = [
  'Help me write an engaging OneWall Feed post',
  'Suggest 5 fun icebreakers for World Chat',
  'Give me a study tip & summary checklist',
  'Draft a warm community announcement',
] as const;

export function AiAssistantModal({
  isOpen,
  displayName,
  onClose,
  onOpenReviewer,
}: AiAssistantModalProps) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copiedEdgeCode, setCopiedEdgeCode] = useState(false);
  const [canRetryLastTurn, setCanRetryLastTurn] = useState(false);
  const [remainingRequests, setRemainingRequests] = useState<number | null>(null);
  const [isStreamingText, setIsStreamingText] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const inFlightRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!isOpen) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const focusTimer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 120);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const container = scrollContainerRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: isStreamingText ? 'auto' : 'smooth' });
  }, [messages, isSending, isStreamingText, isOpen]);

  const sendPrompt = async (params: {
    text: string;
    historyBeforeTurn: AiChatTurn[];
    isRetryInPlace: boolean;
    clearComposer: boolean;
  }) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;

    const controller = new AbortController();
    abortControllerRef.current = controller;

    if (!params.isRetryInPlace) {
      const userMsg: UiMessage = {
        id: `user-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text: params.text,
      };
      setMessages((prev) => [...prev, userMsg]);
    }

    if (params.clearComposer) {
      setInput('');
    }
    setErrorBanner(null);
    setErrorCode(null);
    setCanRetryLastTurn(false);
    setIsSending(true);
    setIsStreamingText(false);

    const streamingMsgId = `model-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    let hasInsertedBubble = false;

    try {
      const result = await askOneWallAiAssistantStream({
        message: params.text,
        history: params.historyBeforeTurn,
        includeProfileContext: true,
        signal: controller.signal,
        onDelta: (accumulated) => {
          if (!accumulated) return;
          if (!hasInsertedBubble) {
            hasInsertedBubble = true;
            setIsStreamingText(true);
            setMessages((prev) => [
              ...prev,
              { id: streamingMsgId, role: 'model', text: accumulated },
            ]);
          } else {
            setMessages((prev) =>
              prev.map((m) => (m.id === streamingMsgId ? { ...m, text: accumulated } : m)),
            );
          }
        },
      });

      setMessages((prev) => {
        if (hasInsertedBubble) {
          return prev.map((m) => (m.id === streamingMsgId ? { ...m, text: result.reply } : m));
        }
        return [...prev, { id: streamingMsgId, role: 'model', text: result.reply }];
      });
      if (typeof result.remainingRequests === 'number') {
        setRemainingRequests(result.remainingRequests);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (hasInsertedBubble) {
        setMessages((prev) => prev.filter((m) => m.id !== streamingMsgId));
      }
      const isRetryable =
        err instanceof AiAssistantError ? err.retryable : true;
      const msg =
        err instanceof AiAssistantError
          ? err.message
          : OPENLINE_HIGH_DEMAND_MESSAGE;
      setErrorBanner(msg);
      setErrorCode(err instanceof AiAssistantError ? err.code ?? null : null);
      setCanRetryLastTurn(isRetryable);
    } finally {
      abortControllerRef.current = null;
      inFlightRef.current = false;
      setIsSending(false);
      setIsStreamingText(false);
    }
  };

  const handleSend = async (promptOverride?: string) => {
    const text = (promptOverride ?? input).trim();
    if (!text || inFlightRef.current) return;

    const lastMessage = messages[messages.length - 1];
    const isSamePendingUserTurn =
      Boolean(errorBanner) &&
      lastMessage?.role === 'user' &&
      lastMessage.text === text;

    const historySlice = isSamePendingUserTurn ? messages.slice(0, -1) : messages;
    const historyBeforeTurn: AiChatTurn[] = historySlice.map((m) => ({
      role: m.role,
      text: m.text,
    }));

    await sendPrompt({
      text,
      historyBeforeTurn,
      isRetryInPlace: isSamePendingUserTurn,
      clearComposer: !promptOverride,
    });
  };

  const handleRetryFailedTurn = async () => {
    if (inFlightRef.current) return;
    const lastMessage = messages[messages.length - 1];
    if (!lastMessage || lastMessage.role !== 'user') return;

    const historyBeforeTurn: AiChatTurn[] = messages.slice(0, -1).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    await sendPrompt({
      text: lastMessage.text,
      historyBeforeTurn,
      isRetryInPlace: true,
      clearComposer: false,
    });
  };

  const handleReset = () => {
    if (inFlightRef.current) return;
    setMessages([]);
    setErrorBanner(null);
    setErrorCode(null);
    setCanRetryLastTurn(false);
    setRemainingRequests(null);
    inputRef.current?.focus();
  };

  const handleCopyEdgeCode = async () => {
    try {
      await navigator.clipboard.writeText(aiAssistantEdgeSource);
      setCopiedEdgeCode(true);
      window.setTimeout(() => setCopiedEdgeCode(false), 2400);
    } catch {
      setCopiedEdgeCode(false);
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-4 bg-black/45 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="ONEWALL AI Assistant"
        >
          <button
            type="button"
            aria-label="Close ONEWALL AI"
            onClick={onClose}
            className="absolute inset-0 cursor-default"
          />

          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="relative z-10 w-full sm:max-w-2xl h-[88dvh] sm:h-[min(700px,86dvh)] flex flex-col rounded-t-3xl sm:rounded-3xl glass-modal overflow-hidden"
          >
            {/* Header */}
            <header className="shrink-0 px-3.5 sm:px-5 py-3.5 border-b border-black/[0.06] dark:border-white/[0.08] bg-white/50 dark:bg-zinc-950/45 backdrop-blur-xl flex items-center justify-between gap-2.5 sm:gap-4 min-w-0">
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                <span className="w-9 h-9 p-0.5 rounded-full overflow-hidden shrink-0 bg-[#580B1F] ring-1 ring-white/50 dark:ring-white/15 shadow-xs flex items-center justify-center">
                  <img
                    src="/onewallnewlogo.png?v=6"
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-contain scale-[1.06]"
                  />
                </span>
                <div className="min-w-0 flex-1">
                  <h2 className="text-[15px] font-bold text-[#1C1014] dark:text-zinc-100 whitespace-nowrap leading-tight">
                    ONEWALL AI
                  </h2>
                  <p className="min-w-0 text-[12px] text-[#5C434B] dark:text-zinc-400 flex items-center gap-1.5 mt-0.5">
                    <span className="min-w-0 truncate">Signed in as {displayName}</span>
                    <span aria-hidden="true" className="hidden sm:inline shrink-0 opacity-60">·</span>
                    <span className="hidden sm:inline-flex items-center gap-1 text-[#881337] dark:text-rose-400 font-medium whitespace-nowrap shrink-0">
                      <ShieldCheck className="w-3 h-3 shrink-0" aria-hidden="true" />
                      Auth protected
                    </span>
                    {remainingRequests !== null && (
                      <>
                        <span aria-hidden="true" className="hidden sm:inline shrink-0 opacity-60">·</span>
                        <span className="hidden sm:inline whitespace-nowrap shrink-0 tabular-nums">
                          {remainingRequests} left
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                {onOpenReviewer && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenReviewer();
                    }}
                    title="Open AI Reviewer study workspace"
                    className="min-h-[36px] px-2.5 sm:px-3 rounded-xl glass-subtle hover:bg-[#881337]/12 dark:hover:bg-rose-500/20 text-[#881337] dark:text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <GraduationCap className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">AI Reviewer</span>
                  </button>
                )}
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    disabled={isSending}
                    title="Clear conversation"
                    aria-label="Clear conversation"
                    className="min-h-[36px] px-2.5 sm:px-3 rounded-xl text-xs font-semibold text-[#5C434B] dark:text-zinc-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Clear</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close AI assistant"
                  className="w-9 h-9 shrink-0 rounded-full glass-subtle hover:bg-black/[0.07] dark:hover:bg-white/[0.12] text-[#1C1014] dark:text-zinc-100 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Conversation Stream */}
            <div
              ref={scrollContainerRef}
              className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-5 py-4 space-y-3 bg-gradient-to-b from-transparent to-black/[0.015] dark:to-white/[0.015]"
            >
              {messages.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-center px-2 py-6">
                  <span className="w-14 h-14 p-1 rounded-full overflow-hidden mb-3.5 shadow-md ring-1 ring-white/60 dark:ring-white/15 bg-[#580B1F] flex items-center justify-center">
                    <img
                      src="/onewallnewlogo.png?v=6"
                      alt="ONEWALL AI"
                      className="w-full h-full object-contain scale-[1.06]"
                    />
                  </span>
                  <h3 className="text-[18px] font-bold tracking-tight text-[#1C1014] dark:text-zinc-100">
                    Ask ONEWALL AI anything
                  </h3>
                  <p className="text-[14px] text-[#5C434B] dark:text-zinc-400 max-w-md mt-1 leading-relaxed">
                    Share your thoughts, brainstorm ideas, get help with school or work, or chat about whatever&apos;s on your mind.
                  </p>

                  <div className="mt-5 w-full grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {STARTER_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="w-full text-left px-3.5 py-3 rounded-2xl glass-subtle hover:border-[#881337]/45 dark:hover:border-rose-400/45 hover:bg-white/85 dark:hover:bg-zinc-800/75 text-[13px] font-medium text-[#1C1014] dark:text-zinc-200 transition-all cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-[1.45] whitespace-pre-wrap break-words ${
                        msg.role === 'user'
                          ? 'bg-[#881337] backdrop-blur-md text-white rounded-br-md shadow-xs'
                          : 'glass-subtle text-[#1C1014] dark:text-zinc-100 rounded-bl-md shadow-xs'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                ))
              )}

              {isSending && !isStreamingText && (
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-2xl rounded-bl-md glass-subtle text-xs font-medium text-[#6F545D] dark:text-zinc-300 shadow-xs">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <span>Thinking...</span>
                  </div>
                </div>
              )}

              {errorBanner && (
                <div
                  role="alert"
                  className="p-3 rounded-2xl bg-amber-50/90 dark:bg-amber-950/55 backdrop-blur-md border border-amber-200/80 dark:border-amber-800/70 text-xs text-amber-900 dark:text-amber-100 space-y-2"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                      <p className="leading-relaxed">{errorBanner}</p>
                    </div>
                    {canRetryLastTurn &&
                      messages[messages.length - 1]?.role === 'user' && (
                        <button
                          type="button"
                          onClick={() => void handleRetryFailedTurn()}
                          disabled={isSending}
                          className="shrink-0 min-h-[32px] px-3 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <RotateCcw className="w-3 h-3" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}
                  </div>
                  {(errorCode === 'NOT_DEPLOYED' ||
                    errorCode === 'MODEL_NOT_FOUND' ||
                    errorCode === 'AI_API_KEY_NOT_CONFIGURED' ||
                    errorCode === 'AI_PROVIDER_AUTH_ERROR' ||
                    errorCode === 'UPSTREAM_UNAVAILABLE') && (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-amber-200/70 dark:border-amber-800/60">
                      <span className="text-[11px] opacity-85">
                        If you haven&apos;t updated <code className="font-mono">ai-assistant</code> in Supabase Dashboard yet, copy &amp; deploy the latest code:
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyEdgeCode()}
                        className="shrink-0 min-h-[28px] px-2.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-zinc-900 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedEdgeCode ? (
                          <>
                            <Check className="w-3 h-3 text-emerald-400 dark:text-emerald-600" aria-hidden="true" />
                            <span>Copied ai-assistant</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            <span>Copy ai-assistant Code</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

            </div>

            {/* Keyboard-Safe Bottom Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="shrink-0 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-black/[0.06] dark:border-white/[0.08] bg-white/55 dark:bg-zinc-950/50 backdrop-blur-xl flex items-end gap-2"
            >
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSend();
                  }
                }}
                rows={1}
                maxLength={2000}
                placeholder="Ask ONEWALL AI..."
                aria-label="Message ONEWALL AI"
                className="flex-1 min-h-[42px] max-h-28 px-3.5 py-2.5 rounded-2xl bg-black/[0.04] dark:bg-white/[0.07] border border-black/[0.06] dark:border-white/[0.08] focus:border-[#881337]/60 dark:focus:border-rose-400/60 focus:bg-white/80 dark:focus:bg-zinc-900/80 focus:outline-none text-[15px] text-[#1C1014] dark:text-zinc-100 placeholder-[#8B6F78] dark:placeholder-zinc-400 resize-none transition-colors"
              />
              <button
                type="submit"
                disabled={isSending || !input.trim()}
                aria-label="Send message to ONEWALL AI"
                className="w-11 h-11 rounded-2xl bg-[#881337] hover:bg-[#6D102A] disabled:opacity-45 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed shadow-xs"
              >
                {isSending ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
