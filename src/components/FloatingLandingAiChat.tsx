import { ArrowUp, RotateCcw, Square, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import {
  AssistantServiceError,
  sendPublicAssistantMessage,
} from '../services/aiAssistantService';
import { AiMarkdownContent } from './AiMarkdownContent';
import { OnewallAiLogo } from './OnewallAiLogo';

interface FloatingLandingAiChatProps {
  onSignIn: () => void;
}

interface GuestChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

const STARTERS = [
  'What is OneWall?',
  'How do I download the app?',
  'Quiz me on a study topic',
];

const MAX_INPUT_LEN = 1200;

function makeId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function FloatingLandingAiChat({ onSignIn }: FloatingLandingAiChatProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<GuestChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [isWaiting, setIsWaiting] = useState(false);
  const [streaming, setStreaming] = useState<{
    id: string;
    fullText: string;
    visibleLen: number;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const streamTimerRef = useRef<number | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);

  const isBusy = isWaiting || streaming !== null;
  const logoMood: 'idle' | 'thinking' | 'talking' = isWaiting
    ? 'thinking'
    : streaming
      ? 'talking'
      : 'idle';

  // Close with Escape when open
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen]);

  // Focus input when opening
  useEffect(() => {
    if (isOpen) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 140);
      return () => window.clearTimeout(id);
    }
  }, [isOpen]);

  // Progressive text reveal
  useEffect(() => {
    if (!streaming) return;
    const { id, fullText, visibleLen } = streaming;
    if (visibleLen >= fullText.length) {
      setMessages((prev) => [...prev, { id, role: 'assistant', content: fullText }]);
      setStreaming(null);
      return;
    }

    const step = Math.max(6, Math.ceil(fullText.length / 45));
    const timer = window.setTimeout(() => {
      setStreaming((prev) => {
        if (!prev || prev.id !== id) return prev;
        let next = Math.min(prev.fullText.length, prev.visibleLen + step);
        const space = prev.fullText.indexOf(' ', next);
        if (space !== -1 && space - next <= 10) next = space + 1;
        return { ...prev, visibleLen: next };
      });
    }, 18);
    streamTimerRef.current = timer;
    return () => {
      window.clearTimeout(timer);
      streamTimerRef.current = null;
    };
  }, [streaming]);

  // Keep latest message visible
  useEffect(() => {
    if (!isOpen) return;
    endRef.current?.scrollIntoView({ behavior: streaming ? 'auto' : 'smooth', block: 'end' });
  }, [isOpen, messages.length, isWaiting, streaming?.visibleLen]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (streamTimerRef.current !== null) window.clearTimeout(streamTimerRef.current);
    };
  }, []);

  function commitPartialStream() {
    if (!streaming) return;
    if (streamTimerRef.current !== null) {
      window.clearTimeout(streamTimerRef.current);
      streamTimerRef.current = null;
    }
    const partial = streaming.fullText.slice(0, Math.max(1, streaming.visibleLen)).trim();
    const msgId = streaming.id;
    setStreaming(null);
    if (partial) {
      setMessages((prev) => [...prev, { id: msgId, role: 'assistant', content: partial }]);
    }
  }

  function handleStop() {
    if (streaming) {
      commitPartialStream();
      return;
    }
    abortRef.current?.abort();
    abortRef.current = null;
    setIsWaiting(false);
  }

  function handleReset() {
    commitPartialStream();
    abortRef.current?.abort();
    abortRef.current = null;
    setIsWaiting(false);
    setMessages([]);
    setDraft('');
    setErrorMsg(null);
    window.setTimeout(() => inputRef.current?.focus(), 60);
  }

  async function handleSend(rawText: string) {
    const trimmed = rawText.trim().slice(0, MAX_INPUT_LEN);
    if (!trimmed || isBusy) return;

    setErrorMsg(null);
    const userMsg: GuestChatMessage = { id: makeId(), role: 'user', content: trimmed };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');

    const controller = new AbortController();
    abortRef.current = controller;
    setIsWaiting(true);

    try {
      const result = await sendPublicAssistantMessage({
        messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setIsWaiting(false);
      setStreaming({
        id: makeId(),
        fullText: result.reply,
        visibleLen: Math.min(result.reply.length, 10),
      });
    } catch (err) {
      setIsWaiting(false);
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (err instanceof AssistantServiceError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('Unable to reach ONEWALL AI right now. Please try again.');
      }
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend(draft);
    }
  }

  const streamText = streaming ? streaming.fullText.slice(0, streaming.visibleLen) : null;

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-40 flex flex-col items-end gap-3 pointer-events-none">
      <AnimatePresence>
        {isOpen && (
          <motion.section
            role="dialog"
            aria-label="ONEWALL AI floating chat"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 12, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto w-[372px] max-w-[calc(100vw-2rem)] h-[510px] max-h-[calc(100vh-6.5rem)] rounded-2xl border border-black/[0.10] dark:border-white/[0.12] bg-white dark:bg-[#111319] shadow-[0_24px_60px_-14px_rgba(24,10,16,0.28)] dark:shadow-[0_24px_60px_-14px_rgba(0,0,0,0.72)] flex flex-col overflow-hidden"
          >
            {/* Header */}
            <header className="shrink-0 px-3.5 py-2.5 border-b border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#111319] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <OnewallAiLogo mood={logoMood} size="xs" ariaLabel="ONEWALL AI" />
                <div className="min-w-0 leading-tight">
                  <p className="text-[13.5px] font-bold text-[#181014] dark:text-zinc-50 truncate">
                    ONEWALL AI
                  </p>
                  <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 truncate">
                    Campus &amp; app assistant
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 0 && (
                  <button
                    type="button"
                    onClick={handleReset}
                    title="New chat"
                    aria-label="Start new chat"
                    className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  title="Close chat"
                  aria-label="Close ONEWALL AI chat"
                  className="w-8 h-8 rounded-lg inline-flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </header>

            {/* Body */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-4 space-y-4">
              {messages.length === 0 && !isWaiting && !streamText ? (
                <div className="h-full flex flex-col items-center justify-center text-center gap-3.5 px-2">
                  <OnewallAiLogo mood="idle" size="md" ariaLabel="ONEWALL AI logo" />
                  <div className="space-y-1">
                    <h2 className="text-[16px] font-semibold tracking-tight text-[#181014] dark:text-zinc-50">
                      Ask ONEWALL AI
                    </h2>
                    <p className="text-[12.5px] text-[#6B5058] dark:text-zinc-400 leading-relaxed max-w-[260px]">
                      Ask about campus features, app downloads, or try a quick study question.
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                    {STARTERS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void handleSend(prompt)}
                        className="px-3 py-1.5 rounded-full border border-black/[0.09] dark:border-white/[0.12] bg-[#FAF8F9] dark:bg-[#191C24] hover:bg-[#F2ECEE] dark:hover:bg-[#222631] text-[12px] font-medium text-[#2A1C21] dark:text-zinc-200 transition-colors cursor-pointer"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((msg) =>
                    msg.role === 'user' ? (
                      <div key={msg.id} className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl bg-[#F2EFF0] dark:bg-[#232631] text-[#181014] dark:text-zinc-100 px-3.5 py-2 text-[13.5px] leading-relaxed whitespace-pre-wrap break-words">
                          {msg.content}
                        </div>
                      </div>
                    ) : (
                      <div key={msg.id} className="flex items-start gap-2 min-w-0">
                        <OnewallAiLogo mood="idle" size="xs" ariaLabel="ONEWALL AI" className="mt-0.5" />
                        <div className="min-w-0 flex-1 text-[13.5px]">
                          <AiMarkdownContent content={msg.content} />
                        </div>
                      </div>
                    ),
                  )}

                  {streamText !== null && (
                    <div className="flex items-start gap-2 min-w-0">
                      <OnewallAiLogo mood="talking" size="xs" ariaLabel="ONEWALL AI" className="mt-0.5" />
                      <div className="min-w-0 flex-1 text-[13.5px]">
                        <AiMarkdownContent content={streamText} isStreaming />
                      </div>
                    </div>
                  )}

                  {isWaiting && (
                    <div className="flex items-center gap-2.5" role="status" aria-live="polite">
                      <OnewallAiLogo mood="thinking" size="xs" ariaLabel="ONEWALL AI thinking" />
                      <span className="text-[12.5px] font-medium text-[#6B5058] dark:text-zinc-400">
                        Thinking...
                      </span>
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-500/30 bg-rose-500/[0.06] dark:bg-rose-500/[0.12] px-3 py-2 text-[12px] text-rose-800 dark:text-rose-200 leading-relaxed"
                    >
                      {errorMsg}
                    </div>
                  )}
                  <div ref={endRef} />
                </>
              )}
            </div>

            {/* Composer */}
            <footer className="shrink-0 p-2.5 border-t border-black/[0.07] dark:border-white/[0.09] bg-white dark:bg-[#111319] space-y-1.5">
              <div className="flex items-end gap-2 rounded-2xl border border-black/[0.10] dark:border-white/[0.12] bg-[#FAF8F9] dark:bg-[#191C24] pl-3.5 pr-1.5 py-1.5 focus-within:border-[#881337]/45 dark:focus-within:border-rose-400/45 transition-colors">
                <textarea
                  ref={inputRef}
                  rows={1}
                  maxLength={MAX_INPUT_LEN}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Ask ONEWALL AI..."
                  aria-label="Ask ONEWALL AI"
                  className="flex-1 min-w-0 max-h-[96px] resize-none bg-transparent py-1 text-[13.5px] text-[#181014] dark:text-zinc-100 placeholder:text-[#785E67] dark:placeholder:text-zinc-400 focus:outline-none leading-snug"
                />
                {isBusy ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    aria-label="Stop generating"
                    title="Stop"
                    className="w-8 h-8 rounded-full bg-[#181014] dark:bg-white text-white dark:text-[#181014] inline-flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <Square className="w-3 h-3 fill-current" aria-hidden="true" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleSend(draft)}
                    disabled={!draft.trim()}
                    aria-label="Send message"
                    title="Send"
                    className="w-8 h-8 rounded-full bg-[#881337] hover:bg-[#6D102A] text-white disabled:opacity-35 inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:cursor-not-allowed"
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                )}
              </div>
              <p className="text-center text-[11px] text-[#6B5058] dark:text-zinc-400">
                <button
                  type="button"
                  onClick={onSignIn}
                  className="font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                >
                  Sign in with Google
                </button>{' '}
                for file summaries, photo enhance &amp; saved chats.
              </p>
            </footer>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Floating Launcher Pill */}
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        aria-label={isOpen ? 'Minimize ONEWALL AI chat' : 'Open ONEWALL AI chat'}
        className="pointer-events-auto h-12 pl-2 pr-2 sm:pr-4 rounded-full border border-black/[0.10] dark:border-white/[0.14] bg-white dark:bg-[#161922] hover:bg-[#FAF6F7] dark:hover:bg-[#1D202B] shadow-[0_12px_32px_-8px_rgba(136,19,55,0.38),0_4px_12px_rgba(0,0,0,0.12)] inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#181014] dark:text-zinc-50 transition-all cursor-pointer"
      >
        <OnewallAiLogo mood={logoMood} size="xs" ariaLabel="ONEWALL AI" />
        <span className="hidden sm:inline whitespace-nowrap">
          {isOpen ? 'Close AI' : 'ONEWALL AI'}
        </span>
      </button>
    </div>
  );
}
