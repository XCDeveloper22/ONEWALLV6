import type { User } from '@supabase/supabase-js';
import {
  Check,
  Copy,
  Database,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  HandHeart,
  HelpCircle,
  ImagePlus,
  Link2,
  Loader2,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createResearchPost,
  deleteResearchPost,
  deleteResearchResponse,
  fetchResearchBundle,
  RESEARCH_AND_EVENT_MEDIA_SQL,
  submitResearchResponse,
  updateResearchPostStatus,
} from '../services/communityPlusService';
import {
  DOCUMENT_ACCEPT_ATTR,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import {
  RESEARCH_FIELDS,
  type ResearchMediaItem,
  type ResearchPostRecord,
  type ResearchPostType,
  type ResearchResponseRecord,
} from '../types/communityPlus';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { useToast } from './ToastProvider';
import { UserAvatar } from './UserAvatar';

interface ResearchViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  searchQuery?: string;
  onOpenProfile: (userId: string) => void;
  onStartPrivateMessage: (userId: string) => void;
}

const POST_TYPE_META: Record<
  ResearchPostType,
  {
    label: string;
    shortLabel: string;
    ctaLabel: string;
    helperText: string;
  }
> = {
  volunteer: {
    label: 'Need Volunteers',
    shortLabel: 'Seeking Volunteers',
    ctaLabel: 'Volunteer to Answer',
    helperText: 'Recruit respondents for surveys, interviews, usability tests, or thesis studies.',
  },
  help: {
    label: 'Research Help',
    shortLabel: 'Need Peer Help',
    ctaLabel: 'Offer Research Help',
    helperText: 'Ask classmates for feedback on methodology, RRL sources, statistics, or editing.',
  },
  paper: {
    label: 'Papers & Findings',
    shortLabel: 'Research Paper',
    ctaLabel: 'Discuss Paper',
    helperText: 'Share preprints, capstone drafts, datasets, or study insights with the community.',
  },
};

function sanitizeExternalUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function formatBytesLabel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return '';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function ResearchView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  membersMap,
  searchQuery = '',
  onOpenProfile,
  onStartPrivateMessage,
}: ResearchViewProps) {
  const { showToast } = useToast();
  const [posts, setPosts] = useState<ResearchPostRecord[]>([]);
  const [responses, setResponses] = useState<ResearchResponseRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [setupMissing, setSetupMissing] = useState(false);

  const [typeFilter, setTypeFilter] = useState<'all' | ResearchPostType>('all');
  const [fieldFilter, setFieldFilter] = useState<string>('all');

  // Composer Modal state
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [postType, setPostType] = useState<ResearchPostType>('volunteer');
  const [field, setField] = useState<string>(RESEARCH_FIELDS[0]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [targetParticipants, setTargetParticipants] = useState('');
  const [compensationNote, setCompensationNote] = useState('');
  const [externalLink, setExternalLink] = useState('');
  const [attachments, setAttachments] = useState<ResearchMediaItem[]>([]);
  const [isDraggingMedia, setIsDraggingMedia] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Response drawer per card
  const [activeResponsePostId, setActiveResponsePostId] = useState<string | null>(null);
  const [responseType, setResponseType] = useState<'volunteer' | 'feedback'>('volunteer');
  const [responseMessage, setResponseMessage] = useState('');
  const [isSubmittingResponse, setIsSubmittingResponse] = useState(false);

  // Photo lightbox & owner-only SQL modal
  const [lightboxImage, setLightboxImage] = useState<{ url: string; name: string } | null>(null);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const loadResearch = useCallback(
    async (quiet = false) => {
      if (!quiet) setIsLoading(true);
      else setIsRefreshing(true);
      try {
        const bundle = await fetchResearchBundle();
        setPosts(bundle.posts);
        setResponses(bundle.responses);
        setSetupMissing(bundle.setupMissing);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Could not load Research Hub',
          message: err instanceof Error ? err.message : 'Please try again.',
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    void loadResearch(false);
  }, [loadResearch]);

  const responsesByPost = useMemo(() => {
    const map = new Map<string, ResearchResponseRecord[]>();
    for (const resp of responses) {
      const list = map.get(resp.research_id) ?? [];
      list.push(resp);
      map.set(resp.research_id, list);
    }
    return map;
  }, [responses]);

  const visiblePosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return posts.filter((post) => {
      if (typeFilter !== 'all' && post.post_type !== typeFilter) return false;
      if (fieldFilter !== 'all' && post.field !== fieldFilter) return false;
      if (q) {
        const resolvedAuthor =
          post.user_id === user.id
            ? displayName
            : membersMap?.[post.user_id]?.display_name?.trim() || post.author_name;
        const hay = `${post.title} ${post.description} ${post.field} ${post.target_participants} ${resolvedAuthor}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [posts, typeFilter, fieldFilter, searchQuery, user.id, displayName, membersMap]);

  async function handleResearchFilesSelected(fileList: FileList | null) {
    const incoming = Array.from(fileList ?? []);
    if (incoming.length === 0 || isUploadingMedia) return;

    const validFiles: File[] = [];
    for (const file of incoming) {
      const check = validateFeedFile(file);
      if ('error' in check) {
        showToast({
          type: 'warning',
          title: `Skipped ${file.name}`,
          message: check.error,
        });
        continue;
      }
      if (check.type === 'audio') {
        showToast({
          type: 'warning',
          title: `Skipped ${file.name}`,
          message: 'Upload images or research documents (PDF, Word, Excel, PowerPoint, CSV, TXT).',
        });
        continue;
      }
      validFiles.push(file);
    }

    if (validFiles.length === 0) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setIsUploadingMedia(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, validFiles.slice(0, 12));
      const researchItems: ResearchMediaItem[] = uploaded.map((item) => ({
        ...item,
        type: item.type === 'audio' ? 'document' : item.type,
      }));
      setAttachments((prev) => [...prev, ...researchItems]);
      showToast({
        type: 'success',
        title: `${uploaded.length} ${uploaded.length === 1 ? 'file' : 'files'} attached`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Attachment upload failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsUploadingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function resetComposer() {
    setTitle('');
    setDescription('');
    setTargetParticipants('');
    setCompensationNote('');
    setExternalLink('');
    setAttachments([]);
    setIsDraggingMedia(false);
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !description.trim() || isCreating || isUploadingMedia) return;

    const cleanLink = sanitizeExternalUrl(externalLink);
    if (externalLink.trim() && !cleanLink) {
      showToast({
        type: 'warning',
        title: 'Invalid external link',
        message: 'Links must start with https:// or http://',
      });
      return;
    }

    setIsCreating(true);
    try {
      const created = await createResearchPost({
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        postType,
        field,
        title,
        description,
        targetParticipants,
        compensationNote,
        externalLink: cleanLink,
        media: attachments,
      });
      setPosts((prev) => [created, ...prev]);
      setIsCreateOpen(false);
      resetComposer();
      showToast({
        type: 'success',
        title: 'Research published',
        message: 'Students and collaborators can now respond.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not publish research',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function handleToggleStatus(post: ResearchPostRecord) {
    const nextStatus = post.status === 'open' ? 'closed' : 'open';
    try {
      const updated = await updateResearchPostStatus(post.id, nextStatus);
      setPosts((prev) =>
        prev.map((item) => (item.id === post.id ? updated ?? { ...item, status: nextStatus } : item)),
      );
      showToast({
        type: 'success',
        title: nextStatus === 'open' ? 'Marked as Open' : 'Marked as Completed / Closed',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Status update failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    }
  }

  async function handleSubmitResponse(e: React.FormEvent, post: ResearchPostRecord) {
    e.preventDefault();
    if (isSubmittingResponse) return;
    const cleanMsg = responseMessage.trim();
    if (responseType === 'feedback' && !cleanMsg) return;

    setIsSubmittingResponse(true);
    try {
      const saved = await submitResearchResponse({
        researchId: post.id,
        researchTitle: post.title,
        researchAuthorId: post.user_id,
        userId: user.id,
        responderName: displayName,
        responderAvatar: avatarUrl ?? '',
        responseType,
        message:
          cleanMsg ||
          (responseType === 'volunteer'
            ? 'I would like to volunteer as a participant for your study.'
            : ''),
      });
      setResponses((prev) => [saved, ...prev]);
      setResponseMessage('');
      showToast({
        type: 'success',
        title: responseType === 'volunteer' ? 'Volunteered for study' : 'Reply posted',
        message:
          post.user_id !== user.id
            ? 'The researcher has been notified.'
            : undefined,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not send response',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSubmittingResponse(false);
    }
  }

  function handleCopySql() {
    void navigator.clipboard?.writeText(RESEARCH_AND_EVENT_MEDIA_SQL);
    setCopiedSql(true);
    window.setTimeout(() => setCopiedSql(false), 2000);
    showToast({ type: 'success', title: 'SQL copied to clipboard' });
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5 pb-12">
        {/* Header */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight">
              Research Hub &amp; Volunteers
            </h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400">
              Ask for thesis or survey volunteers, get help with research papers, and share links, photos, and supporting documents.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 flex-wrap">
            {isOwner && (
              <button
                type="button"
                onClick={() => setIsSqlModalOpen(true)}
                className="min-h-[42px] px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Database className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                <span>{setupMissing ? 'Setup SQL' : 'SQL'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadResearch(true)}
              disabled={isRefreshing}
              aria-label="Refresh research posts"
              className="min-h-[42px] min-w-[42px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Post Research</span>
            </button>
          </div>
        </div>

        {/* Filters Bar */}
        <div className="glass-surface rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all', label: `All (${posts.length})`, icon: FlaskConical },
                { id: 'volunteer', label: 'Need Volunteers', icon: HandHeart },
                { id: 'help', label: 'Research Help', icon: HelpCircle },
                { id: 'paper', label: 'Papers & Findings', icon: FileText },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTypeFilter(tab.id)}
                  className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer transition-colors shrink-0 tabular-nums ${
                    typeFilter === tab.id
                      ? 'bg-[#881337] text-white shadow-sm'
                      : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          <select
            value={fieldFilter}
            onChange={(e) => setFieldFilter(e.target.value)}
            aria-label="Filter by research field"
            className="min-h-[38px] px-3 rounded-xl glass-input text-xs font-semibold"
          >
            <option value="all">All Fields</option>
            {RESEARCH_FIELDS.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>

        {/* Content List */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((idx) => (
              <div key={idx} className="h-64 rounded-2xl glass-surface opacity-70" />
            ))}
          </div>
        ) : visiblePosts.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
            <FlaskConical className="w-9 h-9 mx-auto text-[#881337]/75" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold">No Research Posts Yet</h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
              Need survey participants for your thesis, advice on your paper, or a place to share study files? Publish the first research call.
            </p>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
            >
              Post Research or Request Volunteers
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {visiblePosts.map((post) => {
              const postResponses = responsesByPost.get(post.id) ?? [];
              const volunteerCount = postResponses.filter(
                (r) => r.response_type === 'volunteer',
              ).length;
              const myVolunteered = postResponses.some(
                (r) => r.user_id === user.id && r.response_type === 'volunteer',
              );
              const isOpenDrawer = activeResponsePostId === post.id;
              const canManage = post.user_id === user.id || isOwner;
              const resolvedAuthor =
                post.user_id === user.id
                  ? displayName
                  : membersMap?.[post.user_id]?.display_name?.trim() ||
                    post.author_name ||
                    'Member';
              const resolvedAvatar =
                post.user_id === user.id
                  ? avatarUrl || post.author_avatar
                  : membersMap?.[post.user_id]?.avatar_url || post.author_avatar;

              const imageAttachments = post.media.filter((m) => m.type === 'image');
              const documentAttachments = post.media.filter((m) => m.type !== 'image');
              const safeExternalUrl = sanitizeExternalUrl(post.external_link);
              const meta = POST_TYPE_META[post.post_type] ?? POST_TYPE_META.volunteer;

              return (
                <article
                  key={post.id}
                  className="glass-surface rounded-2xl p-5 h-full flex flex-col justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
                >
                  <div className="space-y-3">
                    {/* Author & Management Header */}
                    <div className="flex items-start justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onOpenProfile(post.user_id)}
                        className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer group"
                      >
                        <UserAvatar
                          name={resolvedAuthor}
                          src={resolvedAvatar}
                          className="w-9 h-9 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-semibold truncate group-hover:underline">
                            {resolvedAuthor}
                          </p>
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400 truncate">
                            {meta.shortLabel} · {post.field} · {formatShortDate(post.created_at)}
                          </p>
                        </div>
                      </button>

                      {canManage && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleStatus(post)}
                            className="min-h-[32px] px-2.5 rounded-lg glass-subtle text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                          >
                            {post.status === 'open' ? 'Close' : 'Reopen'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              void deleteResearchPost(post.id).then(() =>
                                setPosts((prev) => prev.filter((item) => item.id !== post.id)),
                              )
                            }
                            aria-label="Delete research post"
                            className="min-h-[32px] min-w-[32px] rounded-lg glass-subtle hover:text-red-600 flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Title & Description */}
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h2 className="font-serif text-lg font-bold leading-snug text-balance line-clamp-2">
                          {post.title}
                        </h2>
                        <span
                          className={`text-[11px] font-mono font-semibold shrink-0 ${
                            post.status === 'open'
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-[#6B5058] dark:text-zinc-400'
                          }`}
                        >
                          {post.status === 'open' ? 'Open' : 'Closed'}
                        </span>
                      </div>

                      <ExpandableText
                        text={post.description}
                        maxChars={135}
                        maxLines={3}
                        scrollMaxHeightClass="max-h-36"
                        className="text-sm text-[#4C3940] dark:text-zinc-300 leading-relaxed"
                      />
                    </div>

                    {/* Recruitment / Study Details */}
                    {(post.target_participants || post.compensation_note) && (
                      <div className="text-xs text-[#5C434B] dark:text-zinc-300 space-y-1 pt-0.5">
                        {post.target_participants && (
                          <p className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 shrink-0 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                            <span>Needed: {post.target_participants}</span>
                          </p>
                        )}
                        {post.compensation_note && (
                          <p className="flex items-center gap-1.5">
                            <HandHeart className="w-3.5 h-3.5 shrink-0 text-amber-600 dark:text-amber-300" aria-hidden="true" />
                            <span>Note / Incentive: {post.compensation_note}</span>
                          </p>
                        )}
                      </div>
                    )}

                    {/* External Link */}
                    {safeExternalUrl && (
                      <a
                        href={safeExternalUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[40px] px-3.5 py-2 rounded-xl glass-subtle hover:border-[#881337]/50 flex items-center justify-between gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300"
                      >
                        <span className="inline-flex items-center gap-2 min-w-0">
                          <Link2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="truncate">{safeExternalUrl}</span>
                        </span>
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      </a>
                    )}

                    {/* Attached Photos */}
                    {imageAttachments.length > 0 && (
                      <div
                        className={`grid gap-2 ${
                          imageAttachments.length === 1 ? 'grid-cols-1' : 'grid-cols-2'
                        }`}
                      >
                        {imageAttachments.map((img, idx) => (
                          <button
                            key={`${img.url}-${idx}`}
                            type="button"
                            onClick={() =>
                              setLightboxImage({ url: img.url, name: img.name || post.title })
                            }
                            className="relative overflow-hidden rounded-xl border border-black/10 dark:border-white/10 bg-black/5 dark:bg-white/5 cursor-pointer group"
                          >
                            <img
                              src={img.url}
                              alt={img.name || 'Research attachment'}
                              referrerPolicy="no-referrer"
                              className={`w-full object-cover transition-transform duration-200 group-hover:scale-[1.02] ${
                                imageAttachments.length === 1 ? 'h-48' : 'h-32'
                              }`}
                            />
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Attached Files */}
                    {documentAttachments.length > 0 && (
                      <div className="space-y-1.5">
                        {documentAttachments.map((doc, idx) => {
                          const safeDocUrl = sanitizeExternalUrl(doc.url);
                          if (!safeDocUrl) return null;
                          const isSheet =
                            doc.ext === 'csv' || doc.ext === 'xls' || doc.ext === 'xlsx';
                          const FileIcon = isSheet ? FileSpreadsheet : FileText;
                          return (
                            <a
                              key={`${doc.url}-${idx}`}
                              href={safeDocUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[40px] px-3 py-2 rounded-xl glass-subtle hover:border-[#881337]/50 flex items-center justify-between gap-2 text-xs font-semibold"
                            >
                              <span className="flex items-center gap-2 min-w-0">
                                <FileIcon
                                  className="w-4 h-4 shrink-0 text-[#881337] dark:text-rose-300"
                                  aria-hidden="true"
                                />
                                <span className="truncate">{doc.name || 'Research Document'}</span>
                                {doc.sizeBytes ? (
                                  <span className="text-[11px] font-normal text-[#6B5058] dark:text-zinc-400 shrink-0 tabular-nums">
                                    {formatBytesLabel(doc.sizeBytes)}
                                  </span>
                                ) : null}
                              </span>
                              <Download className="w-3.5 h-3.5 shrink-0 text-[#5C434B] dark:text-zinc-400" aria-hidden="true" />
                            </a>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                    <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400 tabular-nums">
                      <span>
                        {volunteerCount} {volunteerCount === 1 ? 'volunteer' : 'volunteers'} ·{' '}
                        {postResponses.length}{' '}
                        {postResponses.length === 1 ? 'response' : 'responses'}
                      </span>
                      {myVolunteered && (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-300 inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          Volunteered
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2 flex-wrap">
                      <button
                        type="button"
                        onClick={() => {
                          if (isOpenDrawer) {
                            setActiveResponsePostId(null);
                          } else {
                            setActiveResponsePostId(post.id);
                            setResponseType(post.post_type === 'volunteer' ? 'volunteer' : 'feedback');
                          }
                        }}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        <MessageSquare className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{isOpenDrawer ? 'Hide Responses' : meta.ctaLabel}</span>
                      </button>

                      {post.user_id !== user.id && (
                        <button
                          type="button"
                          onClick={() => onStartPrivateMessage(post.user_id)}
                          className="min-h-[40px] px-3 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <MessageCircle className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Message</span>
                        </button>
                      )}
                    </div>

                    {isOpenDrawer && (
                      <div className="space-y-3 pt-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                        {post.status === 'open' && (
                          <form
                            onSubmit={(e) => void handleSubmitResponse(e, post)}
                            className="space-y-2"
                          >
                            <div className="flex flex-wrap items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setResponseType('volunteer')}
                                className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                                  responseType === 'volunteer'
                                    ? 'bg-[#881337] text-white'
                                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                                }`}
                              >
                                I will volunteer
                              </button>
                              <button
                                type="button"
                                onClick={() => setResponseType('feedback')}
                                className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                                  responseType === 'feedback'
                                    ? 'bg-[#881337] text-white'
                                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                                }`}
                              >
                                Research advice / Question
                              </button>
                            </div>

                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={responseMessage}
                                onChange={(e) => setResponseMessage(e.target.value)}
                                required={responseType === 'feedback'}
                                placeholder={
                                  responseType === 'volunteer'
                                    ? 'Optional note (e.g. Answered survey! / Available Fri)...'
                                    : 'Share feedback, sources, or a question...'
                                }
                                className="flex-1 min-w-0 min-h-[40px] px-3 rounded-xl glass-input text-xs focus:outline-none focus:border-[#881337]"
                              />
                              <button
                                type="submit"
                                disabled={
                                  isSubmittingResponse ||
                                  (responseType === 'feedback' && !responseMessage.trim())
                                }
                                className="min-h-[40px] px-3.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                              >
                                {isSubmittingResponse ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                                ) : (
                                  <Send className="w-3.5 h-3.5" aria-hidden="true" />
                                )}
                                <span>Send</span>
                              </button>
                            </div>
                          </form>
                        )}

                        {postResponses.length > 0 ? (
                          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                            {postResponses.map((resp) => {
                              const rName =
                                resp.user_id === user.id
                                  ? displayName
                                  : membersMap?.[resp.user_id]?.display_name?.trim() ||
                                    resp.responder_name ||
                                    'Member';
                              return (
                                <div
                                  key={resp.id}
                                  className="rounded-xl glass-subtle px-3 py-2 text-xs space-y-1"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onOpenProfile(resp.user_id)}
                                      className="font-semibold hover:underline cursor-pointer truncate"
                                    >
                                      {rName}{' '}
                                      <span className="font-normal text-[#6B5058] dark:text-zinc-400">
                                        · {resp.response_type === 'volunteer' ? 'Volunteer' : 'Reply'}
                                      </span>
                                    </button>
                                    {(resp.user_id === user.id || isOwner) && (
                                      <button
                                        type="button"
                                        onClick={() =>
                                          void deleteResearchResponse(resp.id).then(() =>
                                            setResponses((prev) =>
                                              prev.filter((item) => item.id !== resp.id),
                                            ),
                                          )
                                        }
                                        aria-label="Delete response"
                                        className="text-[#6B5058] hover:text-red-600 cursor-pointer shrink-0"
                                      >
                                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                                      </button>
                                    )}
                                  </div>
                                  {resp.message && (
                                    <p className="text-[#4C3940] dark:text-zinc-300 leading-relaxed">
                                      {resp.message}
                                    </p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        ) : (
                          <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                            No volunteers or replies yet. Be the first to respond!
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Research Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Post Research or Request Volunteers"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreatePost}
            className="w-full max-w-xl max-h-[92dvh] overflow-y-auto glass-modal rounded-3xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold">
                Post Research or Request Volunteers
              </h2>
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3">
              {/* Post Type Segmented Control */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { id: 'volunteer', label: 'Need Volunteers' },
                    { id: 'help', label: 'Research Help' },
                    { id: 'paper', label: 'Share Paper' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setPostType(mode.id)}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                      postType === mode.id
                        ? 'bg-[#881337] text-white shadow-sm'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                {POST_TYPE_META[postType].helperText}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Research Field</label>
                  <select
                    value={field}
                    onChange={(e) => setField(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    {RESEARCH_FIELDS.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Survey / Paper Link (Optional)
                  </label>
                  <input
                    type="url"
                    value={externalLink}
                    onChange={(e) => setExternalLink(e.target.value)}
                    placeholder="https://forms.gle/... or https://doi.org/..."
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Study / Paper Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    postType === 'volunteer'
                      ? 'e.g. Respondents Needed: AI Study Habits Survey (3–5 mins)'
                      : 'e.g. Need RRL critique on Renewable Microgrid Thesis'
                  }
                  className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">
                  Research Overview / What You Need *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe your research topic, who can participate, ethical confidentiality, or the exact help you need..."
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {postType === 'volunteer'
                      ? 'Target Respondents / Time'
                      : 'Target Scope / Deadline'}
                  </label>
                  <input
                    type="text"
                    value={targetParticipants}
                    onChange={(e) => setTargetParticipants(e.target.value)}
                    placeholder={
                      postType === 'volunteer'
                        ? 'e.g. 50 college students · ~4 min survey'
                        : 'e.g. Chapter 2 review by Friday'
                    }
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Incentive / Swap Note (Optional)
                  </label>
                  <input
                    type="text"
                    value={compensationNote}
                    onChange={(e) => setCompensationNote(e.target.value)}
                    placeholder="e.g. Reciprocal survey answer or raffle"
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm"
                  />
                </div>
              </div>

              {/* Drag & Drop Photos and Files */}
              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Photos &amp; Files (Drag &amp; Drop Posters, Consent Forms, PDFs, Docs, Datasets)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingMedia(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingMedia(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingMedia(false);
                    void handleResearchFilesSelected(e.dataTransfer.files);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  className={`rounded-2xl border-2 border-dashed p-4 transition-colors cursor-pointer ${
                    isDraggingMedia
                      ? 'border-[#881337] bg-[#881337]/10 dark:bg-rose-500/15'
                      : 'border-black/15 dark:border-white/20 glass-subtle hover:border-[#881337]/60'
                  }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={`image/*,${DOCUMENT_ACCEPT_ATTR}`}
                    className="hidden"
                    onChange={(e) => void handleResearchFilesSelected(e.target.files)}
                  />
                  <div className="flex items-center gap-3 text-left">
                    <div className="w-10 h-10 rounded-xl bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                      {isUploadingMedia ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : isDraggingMedia ? (
                        <Upload className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ImagePlus className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold">
                        {isUploadingMedia
                          ? 'Uploading photos and files...'
                          : 'Drag & drop photos or documents here, or click to select'}
                      </p>
                      <p className="text-[11px] text-[#5C434B] dark:text-zinc-400">
                        Images (JPG, PNG, WebP) and files (PDF, DOCX, PPTX, XLSX, CSV, TXT)
                      </p>
                    </div>
                  </div>
                </div>

                {attachments.length > 0 && (
                  <div className="mt-2.5 space-y-2">
                    {attachments.map((item, idx) => (
                      <div
                        key={`${item.url}-${idx}`}
                        className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl glass-subtle"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.type === 'image' ? (
                            <img
                              src={item.url}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-9 h-9 rounded-lg object-cover shrink-0"
                            />
                          ) : (
                            <FileText
                              className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0"
                              aria-hidden="true"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="text-xs font-semibold truncate">{item.name}</p>
                            {item.sizeBytes ? (
                              <p className="text-[11px] text-[#6B5058] dark:text-zinc-400 tabular-nums">
                                {formatBytesLabel(item.sizeBytes)}
                              </p>
                            ) : null}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setAttachments((prev) => prev.filter((_, i) => i !== idx))
                          }
                          aria-label={`Remove ${item.name}`}
                          className="min-h-[30px] min-w-[30px] rounded-lg hover:bg-red-500/15 text-red-600 dark:text-rose-300 flex items-center justify-center cursor-pointer shrink-0"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreateOpen(false)}
                className="min-h-[42px] px-4 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!title.trim() || !description.trim() || isCreating || isUploadingMedia}
                className="min-h-[42px] px-5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Publish Research</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.name}
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90dvh] w-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close image preview"
              className="self-end min-h-[38px] min-w-[38px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.name}
              referrerPolicy="no-referrer"
              className="max-h-[80dvh] w-auto max-w-full rounded-2xl object-contain"
            />
          </div>
        </div>
      )}

      {/* Owner-Only SQL Setup Modal */}
      {isOwner && isSqlModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Research & Events Photo SQL Setup"
          onClick={() => setIsSqlModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[88dvh] overflow-y-auto glass-modal rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg font-bold">
                  Research Hub &amp; Events Photo SQL
                </h2>
                <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                  Run in Supabase SQL Editor to enable research posts, volunteer responses, and event cover photos.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSqlModalOpen(false)}
                aria-label="Close"
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <pre className="p-3.5 rounded-2xl bg-zinc-950 text-zinc-100 text-[11px] font-mono overflow-x-auto max-h-80 leading-relaxed">
              {RESEARCH_AND_EVENT_MEDIA_SQL}
            </pre>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsSqlModalOpen(false)}
                className="min-h-[40px] px-4 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleCopySql}
                className="min-h-[40px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedSql ? (
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{copiedSql ? 'Copied SQL' : 'Copy SQL'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
