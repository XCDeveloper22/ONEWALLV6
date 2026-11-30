import type { User } from '@supabase/supabase-js';
import {
  BarChart3,
  Bookmark,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Database,
  Loader2,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Send,
  Share2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { buildAppPath } from '../lib/router';
import {
  castPollVote,
  createPoll,
  deletePoll,
  FEATURES_SETUP_SQL,
  togglePollClosed,
} from '../services/featuresService';
import { findBlockedWordMatch } from '../services/moderationService';
import type { VerificationMap } from '../services/verificationService';
import {
  POLL_CATEGORIES,
  POLL_MAX_OPTIONS,
  POLL_OPTION_MAX,
  POLL_QUESTION_MAX,
  type PollCategory,
  type PollFilterMode,
  type PollRecord,
  type PollVoteRecord,
  type SaveItemInput,
} from '../types/features';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface PollsViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  isDeveloper?: boolean;
  isVerified: boolean;
  verificationMap: VerificationMap;
  membersMap?: Record<string, ResolvedMemberProfile>;
  developerUserIds?: string[];
  readOnlyMode?: { enabled: boolean; message: string };
  blockedWords?: string[];
  polls: PollRecord[];
  votes: PollVoteRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  cloudReady: boolean;
  accountSlot: string;
  savedSourceIds: Set<string>;
  selectedPollId: string | null;
  onRefresh: () => void;
  onCreated: (created: PollRecord, cloudReady: boolean) => void;
  onUpdatedClosed: (pollId: string, nextClosed: boolean) => void;
  onDeleted: (pollId: string) => void;
  onVotesChanged: () => void;
  onToggleSave: (input: SaveItemInput) => void;
  onShareToFeed: (poll: PollRecord, shareUrl: string) => Promise<void>;
  onOpenProfile: (userId: string) => void;
}

type DeadlinePreset = 'none' | '24h' | '3d' | '7d' | 'custom';

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function isPollExpired(poll: PollRecord): boolean {
  if (poll.is_closed) return true;
  if (!poll.closes_at) return false;
  return new Date(poll.closes_at).getTime() <= Date.now();
}

function formatDeadlineLabel(poll: PollRecord): string {
  if (poll.is_closed) return 'Closed by creator';
  if (!poll.closes_at) return 'No deadline';
  const diffMs = new Date(poll.closes_at).getTime() - Date.now();
  if (diffMs <= 0) return 'Ended';
  const totalMins = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMins / (60 * 24));
  const hours = Math.floor((totalMins % (60 * 24)) / 60);
  const mins = totalMins % 60;
  if (days > 0) return `Ends in ${days}d ${hours}h`;
  if (hours > 0) return `Ends in ${hours}h ${mins}m`;
  return `Ends in ${Math.max(1, mins)}m`;
}

function formatDate(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Just now';
  }
}

export function PollsView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  isDeveloper = false,
  isVerified,
  verificationMap,
  membersMap,
  developerUserIds = [],
  readOnlyMode,
  blockedWords = [],
  polls,
  votes,
  isLoading,
  isRefreshing,
  cloudReady,
  accountSlot,
  savedSourceIds,
  selectedPollId,
  onRefresh,
  onCreated,
  onUpdatedClosed,
  onDeleted,
  onVotesChanged,
  onToggleSave,
  onShareToFeed,
  onOpenProfile,
}: PollsViewProps) {
  const [filterMode, setFilterMode] = useState<PollFilterMode>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [isComposerOpen, setIsComposerOpen] = useState(false);

  const [question, setQuestion] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<PollCategory>('Campus Opinion');
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [optionInputs, setOptionInputs] = useState<string[]>(['', '']);
  const [deadlinePreset, setDeadlinePreset] = useState<DeadlinePreset>('none');
  const [customDeadline, setCustomDeadline] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [votingKey, setVotingKey] = useState<string | null>(null);
  const [copiedPollId, setCopiedPollId] = useState<string | null>(null);
  const [sharedToFeedPollId, setSharedToFeedPollId] = useState<string | null>(null);
  const [sharingToFeedId, setSharingToFeedId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const pollRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!selectedPollId) return;
    const node = pollRefs.current[selectedPollId];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [selectedPollId, polls.length]);

  const votesByPoll = useMemo(() => {
    const map: Record<string, PollVoteRecord[]> = {};
    for (const v of votes) {
      if (!map[v.poll_id]) map[v.poll_id] = [];
      map[v.poll_id].push(v);
    }
    return map;
  }, [votes]);

  const filteredPolls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return polls.filter((poll) => {
      const closed = isPollExpired(poll);
      const pollVotes = votesByPoll[poll.id] ?? [];
      const userVoted = pollVotes.some((v) => v.user_id === user.id);

      if (filterMode === 'open' && closed) return false;
      if (filterMode === 'closed' && !closed) return false;
      if (filterMode === 'multiple' && !poll.allow_multiple) return false;
      if (filterMode === 'mine' && poll.user_id !== user.id) return false;
      if (filterMode === 'voted' && !userVoted) return false;
      if (!q) return true;

      return (
        poll.question.toLowerCase().includes(q) ||
        poll.description.toLowerCase().includes(q) ||
        poll.category.toLowerCase().includes(q) ||
        poll.creator_name.toLowerCase().includes(q) ||
        poll.options.some((o) => o.text.toLowerCase().includes(q))
      );
    });
  }, [polls, votesByPoll, filterMode, searchQuery, user.id]);

  const openCount = useMemo(() => polls.filter((p) => !isPollExpired(p)).length, [polls]);
  const closedCount = useMemo(() => polls.filter((p) => isPollExpired(p)).length, [polls]);
  const multiCount = useMemo(() => polls.filter((p) => p.allow_multiple).length, [polls]);
  const myPollsCount = useMemo(
    () => polls.filter((p) => p.user_id === user.id).length,
    [polls, user.id],
  );
  const votedByMeCount = useMemo(
    () =>
      polls.filter((p) => (votesByPoll[p.id] ?? []).some((v) => v.user_id === user.id)).length,
    [polls, votesByPoll, user.id],
  );

  function computeClosesAtIso(): string | null {
    const now = Date.now();
    if (deadlinePreset === '24h') return new Date(now + 24 * 3600 * 1000).toISOString();
    if (deadlinePreset === '3d') return new Date(now + 3 * 24 * 3600 * 1000).toISOString();
    if (deadlinePreset === '7d') return new Date(now + 7 * 24 * 3600 * 1000).toISOString();
    if (deadlinePreset === 'custom' && customDeadline) {
      const parsed = new Date(customDeadline);
      if (Number.isFinite(parsed.getTime())) {
        return parsed.toISOString();
      }
    }
    return null;
  }

  async function handleCreatePoll(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    setFormError(null);

    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }

    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(
        [question, description, ...optionInputs].join(' '),
        blockedWords,
      );
      if (blockedMatch) {
        setFormError(`Poll blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }

    if (deadlinePreset === 'custom') {
      if (!customDeadline || new Date(customDeadline).getTime() <= Date.now()) {
        setFormError('Pick a future date and time for the poll deadline.');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const { poll, cloudReady: isCloud } = await createPoll({
        userId: user.id,
        creatorName: displayName,
        creatorAvatar: avatarUrl ?? '',
        creatorIsOwner: isOwner,
        creatorIsVerified: isVerified,
        question,
        description,
        category,
        allowMultiple,
        optionTexts: optionInputs,
        closesAt: computeClosesAtIso(),
      });

      setQuestion('');
      setDescription('');
      setOptionInputs(['', '']);
      setAllowMultiple(false);
      setDeadlinePreset('none');
      setCustomDeadline('');
      setIsComposerOpen(false);
      onCreated(poll, isCloud);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to create poll.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleVote(poll: PollRecord, optionId: string) {
    if (isPollExpired(poll)) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    const key = `${poll.id}:${optionId}`;
    if (votingKey === key) return;
    setVotingKey(key);
    try {
      const myVotes = (votesByPoll[poll.id] ?? []).filter((v) => v.user_id === user.id);
      await castPollVote({
        poll,
        userId: user.id,
        optionId,
        currentVotesForPollByUser: myVotes,
      });
      onVotesChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to submit vote.');
    } finally {
      setVotingKey(null);
    }
  }

  async function handleToggleClosed(poll: PollRecord) {
    const next = !poll.is_closed;
    try {
      await togglePollClosed(poll.id, user.id, next, isOwner);
      onUpdatedClosed(poll.id, next);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to update poll.');
    }
  }

  async function handleDelete(pollId: string) {
    if (deletingId) return;
    setDeletingId(pollId);
    try {
      await deletePoll(pollId, user.id, isOwner);
      setConfirmDeleteId(null);
      onDeleted(pollId);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to delete poll.');
    } finally {
      setDeletingId(null);
    }
  }

  function buildShareUrl(pollId: string): string {
    const rel = buildAppPath({ slot: accountSlot, section: 'polls', noteId: pollId });
    return typeof window !== 'undefined' ? `${window.location.origin}${rel}` : rel;
  }

  async function handleCopyPollLink(poll: PollRecord) {
    const url = buildShareUrl(poll.id);
    try {
      await navigator.clipboard.writeText(`${poll.question}\nVote on ONEWALL: ${url}`);
      setCopiedPollId(poll.id);
      window.setTimeout(() => setCopiedPollId(null), 2200);
    } catch {
      setCopiedPollId(null);
    }
  }

  async function handlePostPollToFeed(poll: PollRecord) {
    if (sharingToFeedId === poll.id) return;
    setSharingToFeedId(poll.id);
    try {
      await onShareToFeed(poll, buildShareUrl(poll.id));
      setSharedToFeedPollId(poll.id);
      window.setTimeout(() => setSharedToFeedPollId(null), 2500);
    } finally {
      setSharingToFeedId(null);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(FEATURES_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[#F4EAEE] dark:bg-zinc-950">
      {/* Facebook Left Sidebar */}
      <aside className="w-full lg:w-80 xl:w-[340px] lg:shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-[#E7D5DA] dark:border-zinc-800 p-4 sm:p-5 space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C1014] dark:text-white">Polls &amp; Votes</h1>
            <p className="text-xs sm:text-sm text-[#6B5058] dark:text-zinc-200 mt-0.5">
              {openCount} open · {votes.length} total votes
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh polls"
            className="w-10 h-10 rounded-full bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-300' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-[#7A6169] dark:text-zinc-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search polls or choices..."
            aria-label="Search polls"
            className="w-full pl-9 pr-4 py-2.5 min-h-[42px] text-sm bg-[#F7EFF2] dark:bg-zinc-800 border border-transparent focus:border-[#881337] dark:focus:border-rose-400 focus:bg-white dark:focus:bg-zinc-800 focus:outline-none rounded-full text-[#1C1014] dark:text-white placeholder:text-[#7A6169] dark:placeholder:text-zinc-300"
          />
        </div>

        <button
          type="button"
          onClick={() => setIsComposerOpen((prev) => !prev)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-[#881337] dark:text-rose-200 bg-[#881337]/12 dark:bg-rose-950/60 hover:bg-[#881337]/18 dark:hover:bg-rose-900/60 rounded-xl transition-colors cursor-pointer"
        >
          {isComposerOpen ? (
            <>
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Close poll creator</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create a Poll</span>
            </>
          )}
        </button>

        {/* Filter Rows */}
        <div
          className="grid grid-cols-3 lg:grid-cols-1 gap-1 pt-2 border-t border-[#F3E8EB] dark:border-zinc-800"
          role="tablist"
          aria-label="Filter polls"
        >
          {(
            [
              { id: 'all', label: 'All Polls', count: polls.length },
              { id: 'open', label: 'Open Now', count: openCount },
              { id: 'multiple', label: 'Multiple Choice', count: multiCount },
              { id: 'closed', label: 'Closed', count: closedCount },
              { id: 'voted', label: 'Voted by Me', count: votedByMeCount },
              { id: 'mine', label: 'My Polls', count: myPollsCount },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilterMode(tab.id)}
                className={`px-3 py-2 min-h-[40px] rounded-xl flex items-center justify-center lg:justify-between gap-2 text-xs lg:text-sm font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#F7EFF2] dark:bg-zinc-800 text-[#881337] dark:text-rose-300'
                    : 'text-[#2D141B] dark:text-zinc-100 hover:bg-[#FCF9FA] dark:hover:bg-zinc-800/70'
                }`}
              >
                <span className="truncate">{tab.label}</span>
                <span className="hidden lg:inline text-xs font-mono font-bold text-[#6B5058] dark:text-zinc-200 tabular-nums">
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        {!cloudReady && (
          <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#881337] dark:text-rose-200 bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable Multi-User Cloud SQL</span>
            </button>
          </div>
        )}
      </aside>

      {/* Right Main Polls Stage */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-4 sm:p-6">
        <div className="max-w-3xl mx-auto space-y-5 pb-8">
          {/* Collapsible Create Poll Card */}
          <AnimatePresence>
            {isComposerOpen && (
              <motion.form
                key="poll-creator"
                onSubmit={handleCreatePoll}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-6 space-y-4 shadow-[0_1px_2px_rgba(28,16,20,0.06)]"
              >
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#F3E8EB] dark:border-zinc-800">
                  <div className="flex items-center gap-2">
                    <BarChart3 className="w-5 h-5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    <h2 className="text-base font-bold text-[#1C1014] dark:text-white">Create Community Poll</h2>
                  </div>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as PollCategory)}
                    aria-label="Poll category"
                    className="px-3 py-1.5 min-h-[38px] text-xs sm:text-sm font-semibold bg-[#F7EFF2] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg text-[#4C0519] dark:text-white focus:outline-none cursor-pointer"
                  >
                    {POLL_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                      Poll Question
                    </label>
                    <input
                      type="text"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value.slice(0, POLL_QUESTION_MAX))}
                      placeholder="Ask the community something (e.g., Where should we host this Friday's hangout?)"
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2.5 min-h-[44px] text-sm sm:text-[15px] font-medium bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#8E737B] dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                      Context (optional)
                    </label>
                    <textarea
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      rows={2}
                      placeholder="Add extra survey instructions or context..."
                      disabled={isSubmitting}
                      className="w-full px-3.5 py-2 text-sm bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#8E737B] dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none resize-none"
                    />
                  </div>

                  {/* Choice Mode Toggle */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <span className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-200 mb-1.5">
                        Selection Mode
                      </span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-[#F3E8EB] dark:bg-zinc-800 rounded-xl">
                        <button
                          type="button"
                          onClick={() => setAllowMultiple(false)}
                          className={`py-2 px-3 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            !allowMultiple
                              ? 'bg-white dark:bg-zinc-900 text-[#881337] dark:text-rose-300 shadow-xs'
                              : 'text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white'
                          }`}
                        >
                          Single Choice
                        </button>
                        <button
                          type="button"
                          onClick={() => setAllowMultiple(true)}
                          className={`py-2 px-3 min-h-[40px] text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                            allowMultiple
                              ? 'bg-white dark:bg-zinc-900 text-[#881337] dark:text-rose-300 shadow-xs'
                              : 'text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white'
                          }`}
                        >
                          Multiple Choice
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-200 mb-1.5">
                        Voting Deadline
                      </span>
                      <select
                        value={deadlinePreset}
                        onChange={(e) => setDeadlinePreset(e.target.value as DeadlinePreset)}
                        aria-label="Voting deadline"
                        className="w-full px-3 py-2 min-h-[44px] text-xs sm:text-sm font-semibold bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-[#1C1014] dark:text-white focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none cursor-pointer"
                      >
                        <option value="none">No deadline (open until closed)</option>
                        <option value="24h">Closes in 24 hours</option>
                        <option value="3d">Closes in 3 days</option>
                        <option value="7d">Closes in 7 days</option>
                        <option value="custom">Pick exact date &amp; time...</option>
                      </select>
                    </div>
                  </div>

                  {deadlinePreset === 'custom' && (
                    <div>
                      <label className="block text-xs font-semibold text-[#5C434B] dark:text-zinc-200 mb-1">
                        Custom Closing Date &amp; Time
                      </label>
                      <input
                        type="datetime-local"
                        value={customDeadline}
                        onChange={(e) => setCustomDeadline(e.target.value)}
                        className="w-full sm:w-auto px-3.5 py-2 min-h-[42px] text-sm font-mono bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-[#1C1014] dark:text-white focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                      />
                    </div>
                  )}

                  {/* Options List */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#5C434B] dark:text-zinc-200">
                        Answer Choices ({optionInputs.length}/{POLL_MAX_OPTIONS})
                      </span>
                      {optionInputs.length < POLL_MAX_OPTIONS && (
                        <button
                          type="button"
                          onClick={() => setOptionInputs((prev) => [...prev, ''])}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:text-[#4C0519] dark:hover:text-rose-200 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Add option</span>
                        </button>
                      )}
                    </div>

                    {optionInputs.map((val, idx) => (
                      <div key={idx} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={val}
                          onChange={(e) => {
                            const nextVal = e.target.value.slice(0, POLL_OPTION_MAX);
                            setOptionInputs((prev) =>
                              prev.map((item, i) => (i === idx ? nextVal : item)),
                            );
                          }}
                          placeholder={`Option ${idx + 1}`}
                          aria-label={`Option ${idx + 1}`}
                          disabled={isSubmitting}
                          className="flex-1 px-3.5 py-2 min-h-[42px] text-sm bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#8E737B] dark:placeholder:text-zinc-300 focus:bg-white dark:focus:bg-zinc-800 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                        />
                        {optionInputs.length > 2 && (
                          <button
                            type="button"
                            onClick={() =>
                              setOptionInputs((prev) => prev.filter((_, i) => i !== idx))
                            }
                            aria-label={`Remove option ${idx + 1}`}
                            className="w-10 h-10 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-red-50 dark:hover:bg-red-950/50 text-[#5C434B] dark:text-zinc-200 hover:text-red-700 dark:hover:text-red-300 flex items-center justify-center cursor-pointer"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {formError && (
                  <p
                    role="alert"
                    className="text-xs sm:text-sm text-red-700 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                  >
                    {formError}
                  </p>
                )}

                <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsComposerOpen(false)}
                    className="px-4 py-2 min-h-[42px] text-sm font-semibold text-[#5C434B] dark:text-zinc-200 bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !question.trim()}
                    className="inline-flex items-center gap-2 px-5 py-2 min-h-[42px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Publishing...</span>
                      </>
                    ) : (
                      <>
                        <Send className="w-4 h-4" aria-hidden="true" />
                        <span>Publish Poll</span>
                      </>
                    )}
                  </button>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          {/* Polls Stream */}
          {isLoading ? (
            <div className="space-y-4">
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-52 bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : filteredPolls.length === 0 ? (
            <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl px-6 py-14 text-center shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
              <div className="w-12 h-12 rounded-full bg-[#FFF1F2] dark:bg-rose-950/60 border border-[#FECDD3] dark:border-rose-900 flex items-center justify-center mx-auto mb-4">
                <BarChart3 className="w-6 h-6 text-[#881337] dark:text-rose-300" aria-hidden="true" />
              </div>
              <h2 className="text-xl font-bold text-[#1C1014] dark:text-white mb-1.5">
                {polls.length === 0 ? 'No community polls yet' : 'No matching polls'}
              </h2>
              <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-200 mb-4">
                {polls.length === 0
                  ? 'Start a quick opinion poll or survey and let members vote in real time.'
                  : 'Try another filter tab or search query.'}
              </p>
              {polls.length === 0 && (
                <button
                  type="button"
                  onClick={() => setIsComposerOpen(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[42px] text-sm font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-xl cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Create First Poll</span>
                </button>
              )}
            </div>
          ) : (
            <AnimatePresence initial={false}>
              {filteredPolls.map((poll) => {
                const isOwn = poll.user_id === user.id;
                const closed = isPollExpired(poll);
                const pollVotes = votesByPoll[poll.id] ?? [];
                const totalSelections = pollVotes.length;
                const uniqueVoters = new Set(pollVotes.map((v) => v.user_id)).size;
                const mySelectedIds = new Set(
                  pollVotes.filter((v) => v.user_id === user.id).map((v) => v.option_id),
                );
                const maxVotesInPoll = poll.options.reduce((max, opt) => {
                  const count = pollVotes.filter((v) => v.option_id === opt.id).length;
                  return Math.max(max, count);
                }, 0);
                const isSaved = savedSourceIds.has(`poll:${poll.id}`);

                return (
                  <motion.article
                    key={poll.id}
                    ref={(el) => {
                      pollRefs.current[poll.id] = el;
                    }}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className={`bg-white dark:bg-zinc-900 border rounded-xl p-4 sm:p-5 space-y-4 shadow-[0_1px_2px_rgba(28,16,20,0.06)] ${
                      selectedPollId === poll.id
                        ? 'border-[#881337] dark:border-rose-400 ring-2 ring-[#881337]/15 dark:ring-rose-500/25'
                        : 'border-[#E7D5DA] dark:border-zinc-800'
                    }`}
                  >
                    {/* Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(poll.user_id)}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer group"
                      >
                        {poll.creator_avatar ? (
                          <img
                            src={poll.creator_avatar}
                            alt={poll.creator_name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-full object-cover border border-[#E7D5DA] dark:border-zinc-700 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#580B1F] to-[#9F1239] text-white text-xs font-bold flex items-center justify-center shrink-0">
                            {(poll.creator_name || 'M')[0]?.toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-[15px] font-semibold text-[#1C1014] dark:text-white group-hover:text-[#881337] dark:group-hover:text-rose-300 truncate">
                              {isOwn ? `${displayName} (You)` : poll.creator_name}
                            </span>
                            <UserBadges
                              isOwner={
                                Boolean(verificationMap[poll.user_id]?.is_owner) ||
                                poll.creator_is_owner ||
                                (isOwn && isOwner)
                              }
                              isDeveloper={
                                Boolean(verificationMap[poll.user_id]?.is_developer) ||
                                Boolean(membersMap?.[poll.user_id]?.is_developer) ||
                                developerUserIds.includes(poll.user_id) ||
                                (isOwn && isDeveloper)
                              }
                              isVerified={
                                Boolean(verificationMap[poll.user_id]?.is_verified) ||
                                poll.creator_is_verified ||
                                (isOwn && isVerified)
                              }
                              compact
                            />
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#6B5058] dark:text-zinc-200">
                            <span className="font-semibold text-[#881337] dark:text-rose-300">{poll.category}</span>
                            <span aria-hidden="true">·</span>
                            <span>{poll.allow_multiple ? 'Multiple Choice' : 'Single Choice'}</span>
                            <span aria-hidden="true">·</span>
                            <span>{formatDate(poll.created_at)}</span>
                          </div>
                        </div>
                      </button>

                      <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        <span
                          className={`inline-flex items-center gap-1 text-[13px] font-mono font-semibold ${
                            closed ? 'text-[#7A6169] dark:text-zinc-300' : 'text-emerald-700 dark:text-emerald-300'
                          }`}
                        >
                          <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{formatDeadlineLabel(poll)}</span>
                        </span>

                        {(isOwn || isOwner) && (
                          confirmDeleteId === poll.id ? (
                            <div className="flex items-center gap-1 ml-1">
                              <button
                                type="button"
                                onClick={() => void handleDelete(poll.id)}
                                disabled={deletingId === poll.id}
                                className="px-2.5 py-1 text-xs font-semibold text-white bg-red-600 rounded-lg cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 text-xs text-[#5C434B] dark:text-zinc-200 bg-[#F7EFF2] dark:bg-zinc-800 rounded-lg cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(poll.id)}
                              aria-label="Delete poll"
                              className="min-h-[34px] min-w-[34px] flex items-center justify-center text-[#7A6169] dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )
                        )}
                      </div>
                    </div>

                    {/* Question */}
                    <div>
                      <h3 className="text-lg sm:text-xl font-bold text-[#1C1014] dark:text-white leading-snug">
                        {poll.question}
                      </h3>
                      {poll.description && (
                        <ExpandableText
                          text={poll.description}
                          maxChars={240}
                          maxLines={5}
                          className="mt-1.5 text-[15px] leading-[1.45] text-[#5C434B] dark:text-zinc-100"
                        />
                      )}
                    </div>

                    {/* Voting Options with Live Results Bar */}
                    <div className="space-y-2">
                      {poll.options.map((opt) => {
                        const optVotes = pollVotes.filter((v) => v.option_id === opt.id).length;
                        const pct =
                          totalSelections > 0 ? Math.round((optVotes / totalSelections) * 100) : 0;
                        const selected = mySelectedIds.has(opt.id);
                        const isLeader = maxVotesInPoll > 0 && optVotes === maxVotesInPoll;

                        return (
                          <button
                            key={opt.id}
                            type="button"
                            disabled={closed || votingKey === `${poll.id}:${opt.id}`}
                            onClick={() => void handleVote(poll, opt.id)}
                            className={`relative w-full text-left rounded-xl border overflow-hidden transition-colors ${
                              closed ? 'cursor-default' : 'cursor-pointer'
                            } ${
                              selected
                                ? 'border-[#881337] dark:border-rose-400 bg-[#FFF1F2]/60 dark:bg-rose-950/35'
                                : 'border-[#E7D5DA] dark:border-zinc-700 bg-[#FCF9FA] dark:bg-zinc-800/70 hover:border-[#C7A6B0] dark:hover:border-zinc-500'
                            }`}
                          >
                            {/* Progress fill */}
                            <div
                              className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                selected
                                  ? 'bg-[#881337]/15 dark:bg-rose-500/25'
                                  : isLeader && closed
                                    ? 'bg-[#4C0519]/10 dark:bg-rose-400/20'
                                    : 'bg-[#E7D5DA]/45 dark:bg-zinc-700/60'
                              }`}
                              style={{ width: `${pct}%` }}
                              aria-hidden="true"
                            />

                            <div className="relative px-3.5 py-3 min-h-[46px] flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5">
                              <span className="flex items-center gap-2.5 min-w-0 flex-1">
                                <span
                                  className={`w-5 h-5 shrink-0 flex items-center justify-center border transition-colors ${
                                    poll.allow_multiple ? 'rounded-md' : 'rounded-full'
                                  } ${
                                    selected
                                      ? 'bg-[#881337] border-[#881337] text-white'
                                      : 'bg-white dark:bg-zinc-900 border-[#C7A6B0] dark:border-zinc-500'
                                  }`}
                                >
                                  {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                                </span>
                                <span className="text-[15px] font-semibold text-[#1C1014] dark:text-white break-words">
                                  {opt.text}
                                </span>
                              </span>

                              <span className="flex items-center gap-2 shrink-0 text-[13px] font-mono tabular-nums">
                                <span className="text-[#6B5058] dark:text-zinc-200">
                                  {optVotes} {optVotes === 1 ? 'vote' : 'votes'}
                                </span>
                                <span
                                  className={`font-bold min-w-[38px] text-right ${
                                    selected || isLeader ? 'text-[#881337] dark:text-rose-300' : 'text-[#1C1014] dark:text-white'
                                  }`}
                                >
                                  {pct}%
                                </span>
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Footer: Total Votes + Share + Close + Save */}
                    <div className="pt-3 border-t border-[#F3E8EB] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[13px] font-mono text-[#6B5058] dark:text-zinc-200 tabular-nums">
                        {uniqueVoters} {uniqueVoters === 1 ? 'voter' : 'voters'} · {totalSelections}{' '}
                        {totalSelections === 1 ? 'vote' : 'votes'}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyPollLink(poll)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[13px] font-semibold text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg transition-colors cursor-pointer"
                        >
                          {copiedPollId === poll.id ? (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                              <span className="text-emerald-700 dark:text-emerald-300">Link copied</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Copy Link</span>
                            </>
                          )}
                        </button>

                        <button
                          type="button"
                          disabled={sharingToFeedId === poll.id}
                          onClick={() => void handlePostPollToFeed(poll)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[13px] font-semibold text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {sharedToFeedPollId === poll.id ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-300" aria-hidden="true" />
                              <span className="text-emerald-700 dark:text-emerald-300">Shared to Feed</span>
                            </>
                          ) : (
                            <>
                              <Send className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Share to Feed</span>
                            </>
                          )}
                        </button>

                        {(isOwn || isOwner) && (
                          <button
                            type="button"
                            onClick={() => void handleToggleClosed(poll)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] text-[13px] font-semibold text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white bg-[#FCF9FA] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg transition-colors cursor-pointer"
                          >
                            {poll.is_closed ? (
                              <>
                                <Unlock className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                                <span>Reopen</span>
                              </>
                            ) : (
                              <>
                                <Lock className="w-3.5 h-3.5 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                                <span>Close Poll</span>
                              </>
                            )}
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            onToggleSave({
                              item_type: 'poll',
                              source_id: poll.id,
                              title: poll.question,
                              excerpt: `${poll.options.map((o) => o.text).join(' · ')} (${uniqueVoters} voters)`,
                              author_label: poll.creator_name,
                              source_url: buildShareUrl(poll.id),
                            })
                          }
                          aria-label={isSaved ? 'Unsave poll' : 'Save poll'}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 min-h-[36px] text-[13px] font-semibold rounded-lg border transition-colors cursor-pointer ${
                            isSaved
                              ? 'bg-[#4C0519] border-[#4C0519] text-white'
                              : 'bg-[#FCF9FA] dark:bg-zinc-800 border-[#E7D5DA] dark:border-zinc-700 text-[#5C434B] dark:text-zinc-100 hover:text-[#4C0519] dark:hover:text-white'
                          }`}
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${isSaved ? 'fill-white' : ''}`}
                            aria-hidden="true"
                          />
                          <span>{isSaved ? 'Saved' : 'Save'}</span>
                        </button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          )}
        </div>
      </div>

      {/* Cloud Sync SQL Modal */}
      <AnimatePresence>
        {showSqlModal && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSqlModal(false)}
            className="fixed inset-0 z-50 bg-zinc-950/60 flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-label="Supabase Cloud Sync SQL"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="max-w-xl w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1C1014] dark:text-white">
                    Sync Polls &amp; Votes in Supabase
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-200 mt-1">
                    Run this SQL once in Supabase SQL Editor for live multi-user polling across devices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSqlModal(false)}
                  aria-label="Close modal"
                  className="p-2 text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="relative">
                <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64">
                  {FEATURES_SETUP_SQL}
                </pre>
                <button
                  type="button"
                  onClick={() => void handleCopySql()}
                  className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg cursor-pointer"
                >
                  {copiedSql ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Copy SQL</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setShowSqlModal(false);
                    onRefresh();
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-sm font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-xl cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>I ran the SQL — Sync Now</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
