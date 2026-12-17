import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Copy,
  Database,
  ExternalLink,
  FileText,
  FolderOpen,
  Globe,
  Link2,
  Loader2,
  Lock,
  MessageSquare,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  Send,
  Trash2,
  Upload,
  UserPlus,
  Users,
  X,
  Image as ImageIcon,
} from 'lucide-react';
import { formatCoverPosition, parseCoverPosition } from '../lib/imageProcessing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COMMUNITY_PLUS_SETUP_SQL,
  createGroupPost,
  createStudyGroup,
  deleteGroupMaterial,
  deleteGroupPost,
  deleteStudyGroup,
  fetchGroupWorkspaceDetails,
  fetchStudyGroupsBundle,
  joinStudyGroup,
  leaveStudyGroup,
  sendGroupChatMessage,
  shareGroupMaterial,
  updateStudyGroupCover,
} from '../services/communityPlusService';
import {
  DOCUMENT_ACCEPT_ATTR,
  uploadFeedMediaFiles,
  validateFeedFile,
} from '../services/feedService';
import { fetchUserPhotos } from '../services/photosService';
import type { UserPhotoRecord } from '../types/photos';
import {
  GROUP_TOPICS,
  type GroupChatMessageRecord,
  type GroupPostRecord,
  type GroupSharedMaterialRecord,
  type GroupVisibility,
  type StudyGroupMemberRecord,
  type StudyGroupRecord,
} from '../types/communityPlus';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { useToast } from './ToastProvider';
import { UserAvatar } from './UserAvatar';

interface GroupsViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  membersMap: Record<string, ResolvedMemberProfile>;
  searchQuery?: string;
  onOpenProfile: (userId: string) => void;
  onStartPrivateMessage?: (userId: string) => void;
}

type GroupFilter = 'all' | 'joined' | string;
type GroupInnerTab = 'feed' | 'materials' | 'chat' | 'members';

const BANNER_STYLES: Record<StudyGroupRecord['banner_tone'], string> = {
  maroon: 'from-[#4C0519] via-[#7F1D1D] to-[#9F1239]',
  emerald: 'from-[#064E3B] via-[#065F46] to-[#047857]',
  indigo: 'from-[#1E1B4B] via-[#312E81] to-[#4338CA]',
  amber: 'from-[#451A03] via-[#78350F] to-[#B45309]',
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

function formatClock(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return 'Recently';
  }
}

function getInitials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'G'
  );
}

export function GroupsView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  membersMap,
  searchQuery = '',
  onOpenProfile,
  onStartPrivateMessage,
}: GroupsViewProps) {
  const { showToast } = useToast();
  const [groups, setGroups] = useState<StudyGroupRecord[]>([]);
  const [members, setMembers] = useState<StudyGroupMemberRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [filter, setFilter] = useState<GroupFilter>('all');
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null);
  const [innerTab, setInnerTab] = useState<GroupInnerTab>('feed');

  // Inside selected group state
  const [posts, setPosts] = useState<GroupPostRecord[]>([]);
  const [materials, setMaterials] = useState<GroupSharedMaterialRecord[]>([]);
  const [chatMessages, setChatMessages] = useState<GroupChatMessageRecord[]>([]);
  const [isLoadingWorkspace, setIsLoadingWorkspace] = useState(false);

  // Composers inside group
  const [postBody, setPostBody] = useState('');
  const [postAttachTitle, setPostAttachTitle] = useState('');
  const [postAttachUrl, setPostAttachUrl] = useState('');
  const [postUploadedFileName, setPostUploadedFileName] = useState('');
  const [isDraggingPostFile, setIsDraggingPostFile] = useState(false);
  const [isUploadingPostFile, setIsUploadingPostFile] = useState(false);
  const [isPostingGroup, setIsPostingGroup] = useState(false);
  const postFileInputRef = useRef<HTMLInputElement | null>(null);

  const [chatInput, setChatInput] = useState('');
  const [isSendingChat, setIsSendingChat] = useState(false);
  const [isUpdatingGroupCover, setIsUpdatingGroupCover] = useState(false);
  const [isCoverPickerOpen, setIsCoverPickerOpen] = useState(false);
  const [myPhotosForCover, setMyPhotosForCover] = useState<UserPhotoRecord[]>([]);
  const [isLoadingPhotosForCover, setIsLoadingPhotosForCover] = useState(false);
  const [draftCoverUrl, setDraftCoverUrl] = useState('');
  const [draftCoverPosX, setDraftCoverPosX] = useState(50);
  const [draftCoverPosY, setDraftCoverPosY] = useState(50);
  const [isRepositioningCover, setIsRepositioningCover] = useState(false);
  const [inlineCoverPosX, setInlineCoverPosX] = useState(50);
  const [inlineCoverPosY, setInlineCoverPosY] = useState(50);
  const groupCoverInputRef = useRef<HTMLInputElement | null>(null);
  const inlineDragCoverRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
  } | null>(null);
  const modalDragCoverRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    width: number;
    height: number;
  } | null>(null);

  async function handleOpenCoverPicker() {
    setDraftCoverUrl(selectedGroup?.cover_url || '');
    const pos = parseCoverPosition(selectedGroup?.cover_position);
    setDraftCoverPosX(pos.x);
    setDraftCoverPosY(pos.y);
    setIsCoverPickerOpen(true);
    setIsLoadingPhotosForCover(true);
    try {
      const photos = await fetchUserPhotos(user.id, user.id, true);
      setMyPhotosForCover(photos.filter((p) => Boolean(p.image_url)));
    } catch {
      setMyPhotosForCover([]);
    } finally {
      setIsLoadingPhotosForCover(false);
    }
  }

  async function handleApplyGroupCoverUrl(
    coverUrl: string | null,
    coverPosition?: string,
  ) {
    if (!selectedGroup) return;
    setIsUpdatingGroupCover(true);
    try {
      const nextUrl = coverUrl ?? '';
      const nextPosition = nextUrl
        ? coverPosition || formatCoverPosition(draftCoverPosX, draftCoverPosY)
        : '50% 50%';
      const res = await updateStudyGroupCover(selectedGroup.id, nextUrl, nextPosition);
      setGroups((prev) =>
        prev.map((g) =>
          g.id === selectedGroup.id
            ? { ...g, cover_url: nextUrl, cover_position: nextPosition }
            : g,
        ),
      );
      setIsRepositioningCover(false);
      setIsCoverPickerOpen(false);
      if (!res.syncedToDatabase && isOwner) {
        showToast({
          type: 'info',
          title: 'Cover saved locally',
          message: 'Run the updated SQL Setup once in Supabase so covers sync across all devices.',
        });
      } else {
        showToast({
          type: 'success',
          title: nextUrl ? 'Group cover updated successfully' : 'Group cover reset',
        });
      }
    } catch (error) {
      showToast({
        type: 'error',
        title: error instanceof Error ? error.message : 'Could not update group cover.',
      });
    } finally {
      setIsUpdatingGroupCover(false);
    }
  }

  async function handleUploadGroupCover(file: File) {
    const validation = validateFeedFile(file);
    if ('error' in validation) {
      showToast({ type: 'error', title: validation.error });
      return;
    }
    if (validation.type !== 'image') {
      showToast({ type: 'error', title: 'Please choose an image file for the group cover.' });
      return;
    }
    if (!selectedGroup) return;
    setIsUpdatingGroupCover(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [file]);
      const coverUrl = uploaded[0]?.url;
      if (!coverUrl) throw new Error('Upload failed.');
      setDraftCoverUrl(coverUrl);
      setDraftCoverPosX(50);
      setDraftCoverPosY(50);
      await handleApplyGroupCoverUrl(coverUrl, '50% 50%');
    } catch (error) {
      showToast({
        type: 'error',
        title: error instanceof Error ? error.message : 'Could not update group cover.',
      });
      setIsUpdatingGroupCover(false);
    }
  }

  // Share material modal/inline form
  const [isShareMaterialOpen, setIsShareMaterialOpen] = useState(false);
  const [materialType, setMaterialType] =
    useState<GroupSharedMaterialRecord['material_type']>('notes');
  const [materialTitle, setMaterialTitle] = useState('');
  const [materialSummary, setMaterialSummary] = useState('');
  const [materialUrl, setMaterialUrl] = useState('');
  const [materialUploadedFileName, setMaterialUploadedFileName] = useState('');
  const [isDraggingMaterialFile, setIsDraggingMaterialFile] = useState(false);
  const [isUploadingMaterialFile, setIsUploadingMaterialFile] = useState(false);
  const [isSharingMaterial, setIsSharingMaterial] = useState(false);
  const materialFileInputRef = useRef<HTMLInputElement | null>(null);

  // Create Group modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupTopic, setNewGroupTopic] = useState<string>(GROUP_TOPICS[0]);
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [newGroupVisibility, setNewGroupVisibility] = useState<GroupVisibility>('public');
  const [newGroupBanner, setNewGroupBanner] =
    useState<StudyGroupRecord['banner_tone']>('maroon');
  const [isCreatingGroup, setIsCreatingGroup] = useState(false);

  // SQL Setup drawer for admins
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const [busyMembershipId, setBusyMembershipId] = useState<string | null>(null);

  const loadGroups = useCallback(async (quiet = false) => {
    if (!quiet) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const bundle = await fetchStudyGroupsBundle();
      setGroups(bundle.groups);
      setMembers(bundle.members);
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not load groups',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadGroups(false);
  }, [loadGroups]);

  const loadGroupDetails = useCallback(
    async (groupId: string) => {
      setIsLoadingWorkspace(true);
      try {
        const details = await fetchGroupWorkspaceDetails(groupId);
        setPosts(details.posts);
        setMaterials(details.materials);
        setChatMessages(details.chats);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Could not load group activity',
          message: err instanceof Error ? err.message : 'Please try again.',
        });
      } finally {
        setIsLoadingWorkspace(false);
      }
    },
    [showToast],
  );

  useEffect(() => {
    if (!selectedGroupId) return;
    void loadGroupDetails(selectedGroupId);
  }, [selectedGroupId, loadGroupDetails]);

  const membersByGroup = useMemo(() => {
    const map = new Map<string, StudyGroupMemberRecord[]>();
    for (const m of members) {
      const existing = map.get(m.group_id) ?? [];
      existing.push(m);
      map.set(m.group_id, existing);
    }
    return map;
  }, [members]);

  const myJoinedGroupIds = useMemo(() => {
    const set = new Set<string>();
    for (const m of members) {
      if (m.user_id === user.id) set.add(m.group_id);
    }
    return set;
  }, [members, user.id]);

  const visibleGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return groups.filter((g) => {
      if (filter === 'joined' && !myJoinedGroupIds.has(g.id)) return false;
      if (filter !== 'all' && filter !== 'joined' && g.topic !== filter) return false;
      if (q) {
        const resolvedCreator =
          g.creator_id === user.id
            ? displayName
            : membersMap[g.creator_id]?.display_name?.trim() || g.creator_name;
        const hay = `${g.name} ${g.topic} ${g.description} ${resolvedCreator}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [groups, filter, searchQuery, myJoinedGroupIds, user.id, displayName, membersMap]);

  const selectedGroup = useMemo(
    () => groups.find((g) => g.id === selectedGroupId) ?? null,
    [groups, selectedGroupId],
  );

  useEffect(() => {
    setIsRepositioningCover(false);
    const pos = parseCoverPosition(selectedGroup?.cover_position);
    setInlineCoverPosX(pos.x);
    setInlineCoverPosY(pos.y);
  }, [selectedGroup?.id, selectedGroup?.cover_position]);

  const selectedGroupMembers = useMemo(
    () => (selectedGroup ? membersByGroup.get(selectedGroup.id) ?? [] : []),
    [selectedGroup, membersByGroup],
  );

  const isSelectedGroupMember = selectedGroup ? myJoinedGroupIds.has(selectedGroup.id) : false;

  async function handleCreateGroup(e: React.FormEvent) {
    e.preventDefault();
    if (!newGroupName.trim() || isCreatingGroup) return;
    setIsCreatingGroup(true);
    try {
      const res = await createStudyGroup({
        creatorId: user.id,
        creatorName: displayName,
        creatorAvatar: avatarUrl ?? '',
        name: newGroupName,
        topic: newGroupTopic,
        description: newGroupDesc,
        visibility: newGroupVisibility,
        bannerTone: newGroupBanner,
      });
      setGroups((prev) => [res.group, ...prev]);
      setMembers((prev) => [res.member, ...prev]);
      setIsCreateOpen(false);
      setNewGroupName('');
      setNewGroupDesc('');
      setSelectedGroupId(res.group.id);
      setInnerTab('feed');
      showToast({
        type: 'success',
        title: 'Study Circle created',
        message: `${res.group.name} is now live.`,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not create group',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsCreatingGroup(false);
    }
  }

  async function handleJoinOrLeave(group: StudyGroupRecord) {
    if (busyMembershipId === group.id) return;
    setBusyMembershipId(group.id);
    const joined = myJoinedGroupIds.has(group.id);
    try {
      if (joined) {
        await leaveStudyGroup(group.id, user.id);
        setMembers((prev) =>
          prev.filter((m) => !(m.group_id === group.id && m.user_id === user.id)),
        );
        showToast({ type: 'info', title: `Left ${group.name}` });
      } else {
        const added = await joinStudyGroup({
          groupId: group.id,
          userId: user.id,
          memberName: displayName,
          memberAvatar: avatarUrl ?? '',
          role: 'member',
        });
        setMembers((prev) => [added, ...prev]);
        showToast({ type: 'success', title: `Joined ${group.name}` });
      }
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Membership update failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyMembershipId(null);
    }
  }

  async function handleDeleteGroup(group: StudyGroupRecord) {
    if (group.creator_id !== user.id && !isOwner) return;
    try {
      await deleteStudyGroup(group.id);
      setGroups((prev) => prev.filter((g) => g.id !== group.id));
      setMembers((prev) => prev.filter((m) => m.group_id !== group.id));
      if (selectedGroupId === group.id) setSelectedGroupId(null);
      showToast({ type: 'info', title: 'Group deleted' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Delete failed',
        message: err instanceof Error ? err.message : 'Could not delete group.',
      });
    }
  }

  async function handleGroupPostFileUpload(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || isUploadingPostFile) return;

    const validation = validateFeedFile(file);
    if ('error' in validation) {
      showToast({
        type: 'warning',
        title: 'Unsupported file',
        message: validation.error,
      });
      return;
    }

    setIsUploadingPostFile(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [file]);
      const first = uploaded[0];
      if (!first) throw new Error('No file URL returned after upload.');
      setPostAttachUrl(first.url);
      setPostUploadedFileName(first.name);
      if (!postAttachTitle.trim()) {
        setPostAttachTitle(first.name);
      }
      showToast({
        type: 'success',
        title: 'File attached to post',
        message: first.name,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'File upload failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsUploadingPostFile(false);
      if (postFileInputRef.current) postFileInputRef.current.value = '';
    }
  }

  async function handleGroupMaterialFileUpload(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || isUploadingMaterialFile) return;

    const validation = validateFeedFile(file);
    if ('error' in validation) {
      showToast({
        type: 'warning',
        title: 'Unsupported file',
        message: validation.error,
      });
      return;
    }

    setIsShareMaterialOpen(true);
    setIsUploadingMaterialFile(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [file]);
      const first = uploaded[0];
      if (!first) throw new Error('No file URL returned after upload.');
      setMaterialUrl(first.url);
      setMaterialUploadedFileName(first.name);
      if (!materialTitle.trim()) {
        const cleanTitle = first.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
        if (cleanTitle) setMaterialTitle(cleanTitle);
      }
      showToast({
        type: 'success',
        title: 'Study file ready to share',
        message: first.name,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'File upload failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsUploadingMaterialFile(false);
      if (materialFileInputRef.current) materialFileInputRef.current.value = '';
    }
  }

  async function handleCreatePost(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup || (!postBody.trim() && !postAttachUrl.trim()) || isPostingGroup || isUploadingPostFile) {
      return;
    }
    const cleanUrl = sanitizeExternalUrl(postAttachUrl);
    if (postAttachUrl.trim() && !cleanUrl) {
      showToast({
        type: 'warning',
        title: 'Invalid link URL',
        message: 'Links must start with https:// or http://',
      });
      return;
    }
    setIsPostingGroup(true);
    try {
      const created = await createGroupPost({
        groupId: selectedGroup.id,
        userId: user.id,
        authorName: displayName,
        authorAvatar: avatarUrl ?? '',
        body: postBody.trim() || `Shared ${postAttachTitle.trim() || 'study attachment'}`,
        attachmentTitle: postAttachTitle,
        attachmentUrl: cleanUrl,
      });
      setPosts((prev) => [created, ...prev]);
      setPostBody('');
      setPostAttachTitle('');
      setPostAttachUrl('');
      setPostUploadedFileName('');
      setIsDraggingPostFile(false);
      showToast({ type: 'success', title: 'Posted to group feed' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Post failed',
        message: err instanceof Error ? err.message : 'Could not post update.',
      });
    } finally {
      setIsPostingGroup(false);
    }
  }

  async function handleShareMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup || !materialTitle.trim() || isSharingMaterial || isUploadingMaterialFile) return;
    const cleanUrl = sanitizeExternalUrl(materialUrl);
    if (materialUrl.trim() && !cleanUrl) {
      showToast({
        type: 'warning',
        title: 'Invalid link URL',
        message: 'Material URLs must start with https:// or http://',
      });
      return;
    }
    setIsSharingMaterial(true);
    try {
      const created = await shareGroupMaterial({
        groupId: selectedGroup.id,
        userId: user.id,
        sharerName: displayName,
        materialType,
        title: materialTitle,
        summary: materialSummary,
        materialUrl: cleanUrl,
      });
      setMaterials((prev) => [created, ...prev]);
      setMaterialTitle('');
      setMaterialSummary('');
      setMaterialUrl('');
      setMaterialUploadedFileName('');
      setIsDraggingMaterialFile(false);
      setIsShareMaterialOpen(false);
      showToast({ type: 'success', title: 'Shared material with study circle' });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not share material',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsSharingMaterial(false);
    }
  }

  async function handleSendChat(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedGroup || !chatInput.trim() || isSendingChat) return;
    setIsSendingChat(true);
    try {
      const created = await sendGroupChatMessage({
        groupId: selectedGroup.id,
        userId: user.id,
        senderName: displayName,
        senderAvatar: avatarUrl ?? '',
        body: chatInput,
      });
      setChatMessages((prev) => [...prev, created]);
      setChatInput('');
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Message failed',
        message: err instanceof Error ? err.message : 'Could not send message.',
      });
    } finally {
      setIsSendingChat(false);
    }
  }

  const canViewSelectedContent =
    !selectedGroup ||
    selectedGroup.visibility === 'public' ||
    isSelectedGroupMember ||
    selectedGroup.creator_id === user.id ||
    isOwner;

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-6 pb-12">
        {selectedGroup ? (
          /* ======================== SELECTED GROUP WORKSPACE ======================== */
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setSelectedGroupId(null)}
                className="inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl glass-subtle hover:border-[#881337] text-xs font-semibold cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <span>All Study Circles</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void loadGroupDetails(selectedGroup.id)}
                  aria-label="Refresh group"
                  className="min-h-[40px] min-w-[40px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isLoadingWorkspace ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {(selectedGroup.creator_id === user.id || isOwner) && (
                  <button
                    type="button"
                    onClick={() => void handleDeleteGroup(selectedGroup)}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 border border-red-200 dark:border-red-900 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Delete</span>
                  </button>
                )}
              </div>
            </div>

            {/* Group Cover & Header */}
            <div className="glass-surface rounded-2xl overflow-hidden shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
              <div
                onPointerDown={(e) => {
                  if (!isRepositioningCover || !selectedGroup.cover_url) return;
                  if ((e.target as HTMLElement).closest('button')) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  inlineDragCoverRef.current = {
                    pointerId: e.pointerId,
                    startX: e.clientX,
                    startY: e.clientY,
                    originX: inlineCoverPosX,
                    originY: inlineCoverPosY,
                    width: rect.width,
                    height: rect.height,
                  };
                }}
                onPointerMove={(e) => {
                  const drag = inlineDragCoverRef.current;
                  if (!drag || drag.pointerId !== e.pointerId) return;
                  const dx = ((e.clientX - drag.startX) / Math.max(120, drag.width)) * -100;
                  const dy = ((e.clientY - drag.startY) / Math.max(80, drag.height)) * -100;
                  setInlineCoverPosX(Math.max(0, Math.min(100, drag.originX + dx)));
                  setInlineCoverPosY(Math.max(0, Math.min(100, drag.originY + dy)));
                }}
                onPointerUp={(e) => {
                  if (inlineDragCoverRef.current?.pointerId === e.pointerId) {
                    inlineDragCoverRef.current = null;
                  }
                }}
                onPointerCancel={(e) => {
                  if (inlineDragCoverRef.current?.pointerId === e.pointerId) {
                    inlineDragCoverRef.current = null;
                  }
                }}
                className={`relative h-36 sm:h-44 ${selectedGroup.cover_url ? '' : `bg-gradient-to-r ${BANNER_STYLES[selectedGroup.banner_tone]}`} p-5 flex items-end justify-between gap-3 text-white overflow-hidden select-none ${
                  isRepositioningCover && selectedGroup.cover_url
                    ? 'touch-none cursor-grab active:cursor-grabbing ring-2 ring-inset ring-white/70'
                    : ''
                }`}
              >
                {selectedGroup.cover_url && (
                  <div className="absolute inset-0 z-0">
                    <img
                      src={selectedGroup.cover_url}
                      alt={selectedGroup.name}
                      draggable={false}
                      style={{
                        objectPosition: isRepositioningCover
                          ? `${Math.round(inlineCoverPosX)}% ${Math.round(inlineCoverPosY)}%`
                          : selectedGroup.cover_position || '50% 50%',
                      }}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                  </div>
                )}

                {isRepositioningCover && selectedGroup.cover_url && (
                  <div className="absolute top-3 left-3 z-20 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/65 text-white text-[11px] font-medium backdrop-blur-md pointer-events-none">
                    <Move className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Drag cover to reposition ({Math.round(inlineCoverPosX)}% {Math.round(inlineCoverPosY)}%)</span>
                  </div>
                )}

                <div className="relative z-10 min-w-0">
                  <p className="text-xs font-mono uppercase tracking-wider text-white/80">
                    {selectedGroup.topic} ·{' '}
                    {selectedGroup.visibility === 'private' ? 'Private Circle' : 'Public Circle'}
                  </p>
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold truncate mt-1">
                    {selectedGroup.name}
                  </h1>
                </div>
                {(selectedGroup.creator_id === user.id || isOwner) && (
                  <div className="relative z-10 flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      ref={groupCoverInputRef}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleUploadGroupCover(file);
                        e.target.value = '';
                      }}
                    />
                    {isRepositioningCover && selectedGroup.cover_url ? (
                      <>
                        <button
                          type="button"
                          disabled={isUpdatingGroupCover}
                          onClick={() => {
                            setInlineCoverPosX(50);
                            setInlineCoverPosY(50);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Center</span>
                        </button>
                        <button
                          type="button"
                          disabled={isUpdatingGroupCover}
                          onClick={() => {
                            const pos = parseCoverPosition(selectedGroup.cover_position);
                            setInlineCoverPosX(pos.x);
                            setInlineCoverPosY(pos.y);
                            setIsRepositioningCover(false);
                          }}
                          className="px-2.5 py-1.5 rounded-xl bg-black/55 hover:bg-black/75 backdrop-blur-md text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isUpdatingGroupCover}
                          onClick={() =>
                            void handleApplyGroupCoverUrl(
                              selectedGroup.cover_url || '',
                              formatCoverPosition(inlineCoverPosX, inlineCoverPosY),
                            )
                          }
                          className="px-3 py-1.5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors shadow-sm"
                        >
                          {isUpdatingGroupCover ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Save</span>
                        </button>
                      </>
                    ) : (
                      <>
                        {selectedGroup.cover_url && (
                          <button
                            type="button"
                            disabled={isUpdatingGroupCover}
                            onClick={() => {
                              const pos = parseCoverPosition(selectedGroup.cover_position);
                              setInlineCoverPosX(pos.x);
                              setInlineCoverPosY(pos.y);
                              setIsRepositioningCover(true);
                            }}
                            className="px-3 py-1.5 rounded-xl bg-black/45 hover:bg-black/65 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                          >
                            <Move className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Reposition</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={isUpdatingGroupCover}
                          onClick={() => void handleOpenCoverPicker()}
                          className="px-3 py-1.5 rounded-xl bg-black/45 hover:bg-black/65 backdrop-blur-md text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                        >
                          {isUpdatingGroupCover ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Change Cover</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              <div className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <p className="text-sm text-[#4C3940] dark:text-zinc-300 leading-relaxed">
                    {selectedGroup.description || 'Collaborative topic & study group on ONEWALL.'}
                  </p>
                  <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                    {selectedGroupMembers.length}{' '}
                    {selectedGroupMembers.length === 1 ? 'member' : 'members'} · Led by{' '}
                    {selectedGroup.creator_id === user.id
                      ? displayName
                      : membersMap[selectedGroup.creator_id]?.display_name?.trim() ||
                        selectedGroup.creator_name}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={busyMembershipId === selectedGroup.id}
                  onClick={() => void handleJoinOrLeave(selectedGroup)}
                  className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
                    isSelectedGroupMember
                      ? 'glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/70 text-[#4C0519] dark:text-rose-200'
                      : 'bg-[#881337] hover:bg-[#6D102A] text-white'
                  }`}
                >
                  {isSelectedGroupMember ? (
                    <>
                      <Check className="w-4 h-4" aria-hidden="true" />
                      <span>Joined Circle</span>
                    </>
                  ) : (
                    <>
                      <UserPlus className="w-4 h-4" aria-hidden="true" />
                      <span>Join Circle</span>
                    </>
                  )}
                </button>
              </div>

              {/* Inner Navigation Tabs */}
              <div className="px-4 sm:px-5 pb-3 border-t border-black/[0.06] dark:border-white/[0.08] pt-3 flex items-center gap-2 overflow-x-auto scrollbar-none">
                {(
                  [
                    { id: 'feed', label: `Feed (${posts.length})`, icon: FileText },
                    { id: 'materials', label: `Study Notes & Guides (${materials.length})`, icon: BookOpen },
                    { id: 'chat', label: `Group Chat (${chatMessages.length})`, icon: MessageSquare },
                    { id: 'members', label: `Members (${selectedGroupMembers.length})`, icon: Users },
                  ] as const
                ).map((tab) => {
                  const Icon = tab.icon;
                  const active = innerTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInnerTab(tab.id)}
                      className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer transition-colors tabular-nums ${
                        active
                          ? 'bg-[#881337] text-white shadow-sm'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {!canViewSelectedContent ? (
              <div className="glass-surface rounded-2xl p-8 text-center space-y-3">
                <Lock className="w-8 h-8 mx-auto text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <h2 className="font-serif text-xl font-semibold">Private Study Circle</h2>
                <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
                  Join this circle to unlock its discussion feed, shared study notes, and group chat.
                </p>
                <button
                  type="button"
                  onClick={() => void handleJoinOrLeave(selectedGroup)}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
                >
                  Join Study Circle
                </button>
              </div>
            ) : innerTab === 'feed' ? (
              <div className="space-y-4">
                <form
                  onSubmit={handleCreatePost}
                  onDragEnter={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPostFile(true);
                  }}
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPostFile(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (e.currentTarget === e.target) setIsDraggingPostFile(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPostFile(false);
                    void handleGroupPostFileUpload(e.dataTransfer.files);
                  }}
                  className={`glass-surface rounded-2xl p-4 space-y-3 transition-colors ${
                    isDraggingPostFile ? 'ring-2 ring-[#881337]' : ''
                  }`}
                >
                  <textarea
                    value={postBody}
                    onChange={(e) => setPostBody(e.target.value)}
                    rows={3}
                    placeholder={
                      isSelectedGroupMember
                        ? `Share a question, recap, or study announcement in ${selectedGroup.name}...`
                        : 'Join this group or post a public circle note...'
                    }
                    className="w-full rounded-xl glass-input px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#881337]"
                  />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      type="text"
                      value={postAttachTitle}
                      onChange={(e) => setPostAttachTitle(e.target.value)}
                      placeholder="Optional resource title (e.g. Midterm Syllabus)"
                      className="min-h-[40px] px-3 rounded-xl glass-input text-xs focus:outline-none focus:border-[#881337]"
                    />
                    <input
                      type="url"
                      value={postAttachUrl}
                      onChange={(e) => {
                        setPostAttachUrl(e.target.value);
                        if (!e.target.value.trim()) setPostUploadedFileName('');
                      }}
                      placeholder="Optional https:// link or drop file below"
                      className="min-h-[40px] px-3 rounded-xl glass-input text-xs focus:outline-none focus:border-[#881337]"
                    />
                  </div>

                  {/* Drag and Drop Attachment Area */}
                  <div>
                    <input
                      ref={postFileInputRef}
                      type="file"
                      accept={`image/*,video/*,${DOCUMENT_ACCEPT_ATTR}`}
                      onChange={(e) => void handleGroupPostFileUpload(e.target.files)}
                      className="hidden"
                    />
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => !isUploadingPostFile && postFileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if ((e.key === 'Enter' || e.key === ' ') && !isUploadingPostFile) {
                          e.preventDefault();
                          postFileInputRef.current?.click();
                        }
                      }}
                      className={`rounded-xl border-2 border-dashed px-3.5 py-2.5 transition-colors cursor-pointer ${
                        isDraggingPostFile
                          ? 'border-[#881337] bg-[#881337]/10 dark:bg-rose-950/35'
                          : 'border-black/15 dark:border-white/15 hover:border-[#881337]/60 glass-subtle'
                      }`}
                    >
                      {isUploadingPostFile ? (
                        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#881337] dark:text-rose-300">
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                          <span>Uploading attachment...</span>
                        </div>
                      ) : postUploadedFileName && postAttachUrl ? (
                        <div
                          className="flex items-center justify-between gap-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <FileText
                              className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0"
                              aria-hidden="true"
                            />
                            <span className="text-xs font-semibold truncate">
                              {postUploadedFileName}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setPostUploadedFileName('');
                              setPostAttachUrl('');
                            }}
                            aria-label="Remove attached file"
                            className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#6B5058] dark:text-zinc-400 cursor-pointer shrink-0"
                          >
                            <X className="w-4 h-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-2 text-xs text-[#5C434B] dark:text-zinc-300">
                          <Upload
                            className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0"
                            aria-hidden="true"
                          />
                          <span>
                            <span className="font-semibold text-[#1C1014] dark:text-zinc-100">
                              Drag &amp; drop a study file
                            </span>{' '}
                            (PDF, DOCS, slides, or media) or tap to browse
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={
                        (!postBody.trim() && !postAttachUrl.trim()) ||
                        isPostingGroup ||
                        isUploadingPostFile
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      {isPostingGroup ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Send className="w-3.5 h-3.5" aria-hidden="true" />
                      )}
                      <span>Post to Circle</span>
                    </button>
                  </div>
                </form>

                {posts.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400">
                    No discussion posts in this circle yet. Start the conversation above!
                  </div>
                ) : (
                  posts.map((post) => {
                    const cleanAttachment = sanitizeExternalUrl(post.attachment_url);
                    const postAuthorName =
                      post.user_id === user.id
                        ? displayName
                        : membersMap[post.user_id]?.display_name?.trim() ||
                          post.author_name ||
                          'Member';
                    const postAuthorAvatar =
                      post.user_id === user.id
                        ? avatarUrl || ''
                        : membersMap[post.user_id]?.avatar_url || post.author_avatar || '';
                    return (
                      <article
                        key={post.id}
                        className="glass-surface rounded-2xl p-4 sm:p-5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenProfile(post.user_id)}
                            className="flex items-center gap-2.5 text-left cursor-pointer"
                          >
                            <UserAvatar
                              src={postAuthorAvatar}
                              name={postAuthorName}
                              className="w-9 h-9 border border-[#DEC7CE] dark:border-zinc-700 shrink-0"
                              fallbackClassName="bg-[#881337] text-white font-bold shrink-0"
                            />
                            <div>
                              <p className="text-sm font-semibold">{postAuthorName}</p>
                              <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                                {formatClock(post.created_at)}
                              </p>
                            </div>
                          </button>

                          {(post.user_id === user.id || isOwner) && (
                            <button
                              type="button"
                              onClick={() =>
                                void deleteGroupPost(post.id).then(() =>
                                  setPosts((prev) => prev.filter((p) => p.id !== post.id)),
                                )
                              }
                              aria-label="Delete group post"
                              className="p-2 text-[#8E737B] hover:text-red-600 rounded-lg cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" aria-hidden="true" />
                            </button>
                          )}
                        </div>

                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{post.body}</p>

                        {(post.attachment_title || cleanAttachment) && (
                          <div className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2 min-w-0">
                              <Link2 className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                              <span className="text-xs font-semibold truncate">
                                {post.attachment_title || cleanAttachment}
                              </span>
                            </div>
                            {cleanAttachment && (
                              <a
                                href={cleanAttachment}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline shrink-0"
                              >
                                <span>Open</span>
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })
                )}
              </div>
            ) : innerTab === 'materials' ? (
              <div
                className="space-y-4"
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingMaterialFile(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingMaterialFile(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (e.currentTarget === e.target) setIsDraggingMaterialFile(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingMaterialFile(false);
                  void handleGroupMaterialFileUpload(e.dataTransfer.files);
                }}
              >
                <div
                  className={`glass-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${
                    isDraggingMaterialFile ? 'ring-2 ring-[#881337]' : ''
                  }`}
                >
                  <div>
                    <h2 className="font-serif text-lg font-semibold">Shared Study Notes &amp; Guides</h2>
                    <p className="text-xs text-[#6B5058] dark:text-zinc-400">
                      Drag &amp; drop lecture notes, study guides, slide decks, or share links with your circle.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsShareMaterialOpen((v) => !v)}
                    className="min-h-[40px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    <span>{isShareMaterialOpen ? 'Close Form' : 'Share Study Note'}</span>
                  </button>
                </div>

                {isShareMaterialOpen && (
                  <form
                    onSubmit={handleShareMaterial}
                    className="glass-surface rounded-2xl p-4 sm:p-5 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <select
                        value={materialType}
                        onChange={(e) =>
                          setMaterialType(
                            e.target.value as GroupSharedMaterialRecord['material_type'],
                          )
                        }
                        className="min-h-[40px] px-3 rounded-xl glass-input text-xs font-semibold"
                      >
                        <option value="notes">Lecture Notes</option>
                        <option value="reviewer">Study Guide</option>
                        <option value="slides">Slides / Deck</option>
                        <option value="link">Study Link</option>
                      </select>
                      <input
                        type="text"
                        required
                        value={materialTitle}
                        onChange={(e) => setMaterialTitle(e.target.value)}
                        placeholder="Material title *"
                        className="sm:col-span-2 min-h-[40px] px-3 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                      />
                    </div>

                    <textarea
                      value={materialSummary}
                      onChange={(e) => setMaterialSummary(e.target.value)}
                      rows={3}
                      placeholder="Key concepts, exam pointers, or study notes summary..."
                      className="w-full px-3 py-2.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                    />

                    <input
                      type="url"
                      value={materialUrl}
                      onChange={(e) => {
                        setMaterialUrl(e.target.value);
                        if (!e.target.value.trim()) setMaterialUploadedFileName('');
                      }}
                      placeholder="Optional https:// link or drop a file below"
                      className="w-full min-h-[40px] px-3 rounded-xl glass-input text-xs focus:outline-none focus:border-[#881337]"
                    />

                    {/* Drag and Drop Study File Upload */}
                    <div>
                      <input
                        ref={materialFileInputRef}
                        type="file"
                        accept={`image/*,video/*,${DOCUMENT_ACCEPT_ATTR}`}
                        onChange={(e) => void handleGroupMaterialFileUpload(e.target.files)}
                        className="hidden"
                      />
                      <div
                        role="button"
                        tabIndex={0}
                        onClick={() =>
                          !isUploadingMaterialFile && materialFileInputRef.current?.click()
                        }
                        onKeyDown={(e) => {
                          if (
                            (e.key === 'Enter' || e.key === ' ') &&
                            !isUploadingMaterialFile
                          ) {
                            e.preventDefault();
                            materialFileInputRef.current?.click();
                          }
                        }}
                        className={`rounded-2xl border-2 border-dashed p-3.5 text-center transition-colors cursor-pointer ${
                          isDraggingMaterialFile
                            ? 'border-[#881337] bg-[#881337]/10 dark:bg-rose-950/35'
                            : 'border-black/15 dark:border-white/15 hover:border-[#881337]/60 glass-subtle'
                        }`}
                      >
                        {isUploadingMaterialFile ? (
                          <div className="flex items-center justify-center gap-2 py-1 text-xs font-semibold text-[#881337] dark:text-rose-300">
                            <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                            <span>Uploading study file...</span>
                          </div>
                        ) : materialUploadedFileName && materialUrl ? (
                          <div
                            className="flex items-center justify-between gap-2 text-left"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <FileText
                                className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0"
                                aria-hidden="true"
                              />
                              <span className="text-xs font-semibold truncate">
                                {materialUploadedFileName}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setMaterialUploadedFileName('');
                                setMaterialUrl('');
                              }}
                              aria-label="Remove attached study file"
                              className="min-h-[34px] min-w-[34px] rounded-lg hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-[#6B5058] dark:text-zinc-400 cursor-pointer shrink-0"
                            >
                              <X className="w-4 h-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <Upload
                              className="w-4 h-4 mx-auto text-[#881337] dark:text-rose-400"
                              aria-hidden="true"
                            />
                            <p className="text-xs font-semibold">
                              Drag &amp; drop notes, PDF, DOCS, slides, or media here
                            </p>
                            <p className="text-[11px] text-[#6B5058] dark:text-zinc-400">
                              or tap to browse files from your device
                            </p>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setIsShareMaterialOpen(false);
                          setIsDraggingMaterialFile(false);
                        }}
                        className="min-h-[40px] px-3.5 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={
                          !materialTitle.trim() || isSharingMaterial || isUploadingMaterialFile
                        }
                        className="min-h-[40px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {isSharingMaterial ? 'Sharing...' : 'Publish Material'}
                      </button>
                    </div>
                  </form>
                )}

                {materials.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#6B5058] dark:text-zinc-400">
                    No study notes or materials shared in this group yet.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {materials.map((mat) => {
                      const cleanLink = sanitizeExternalUrl(mat.material_url);
                      return (
                        <div
                          key={mat.id}
                          className="glass-surface rounded-2xl p-4 flex flex-col justify-between gap-3"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-mono uppercase tracking-wider text-[#881337] dark:text-rose-300 font-semibold flex items-center gap-1">
                                <BookOpen className="w-3 h-3" aria-hidden="true" />
                                {mat.material_type === 'reviewer' ? 'study guide' : mat.material_type}
                              </span>
                              {(mat.user_id === user.id || isOwner) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void deleteGroupMaterial(mat.id).then(() =>
                                      setMaterials((prev) => prev.filter((m) => m.id !== mat.id)),
                                    )
                                  }
                                  aria-label="Delete shared material"
                                  className="p-1.5 text-[#8E737B] hover:text-red-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                            </div>
                            <h3 className="font-semibold text-base">{mat.title}</h3>
                            {mat.summary && (
                              <p className="text-xs text-[#5C434B] dark:text-zinc-400 leading-relaxed whitespace-pre-wrap">
                                {mat.summary}
                              </p>
                            )}
                          </div>

                          <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2 text-xs">
                            <span className="text-[#6B5058] dark:text-zinc-400 truncate">
                              Shared by{' '}
                              {mat.user_id === user.id
                                ? displayName
                                : membersMap[mat.user_id]?.display_name?.trim() ||
                                  mat.sharer_name}
                            </span>
                            {cleanLink && (
                              <a
                                href={cleanLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-[#881337] dark:text-rose-300 hover:underline shrink-0"
                              >
                                <span>Open Resource</span>
                                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : innerTab === 'chat' ? (
              /* Group Chat Tab */
              <div className="glass-surface rounded-2xl overflow-hidden flex flex-col h-[500px]">
                <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                    {selectedGroup.name} · Circle Chat
                  </span>
                  <span className="text-[11px] font-mono text-[#8E737B] tabular-nums">
                    {chatMessages.length} messages
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {chatMessages.length === 0 ? (
                    <div className="h-full flex flex-col items-center justify-center text-center text-sm text-[#6B5058] dark:text-zinc-400">
                      <MessageSquare className="w-7 h-7 mb-2 text-[#881337]/60" aria-hidden="true" />
                      <p>No messages yet in this circle chat.</p>
                    </div>
                  ) : (
                    chatMessages.map((msg) => {
                      const isMine = msg.user_id === user.id;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                        >
                          <div className="flex items-center gap-1.5 mb-1">
                            <button
                              type="button"
                              onClick={() => onOpenProfile(msg.user_id)}
                              className="text-[11px] font-semibold text-[#5C434B] dark:text-zinc-400 hover:underline cursor-pointer"
                            >
                              {isMine
                                ? 'You'
                                : membersMap[msg.user_id]?.display_name?.trim() ||
                                  msg.sender_name}
                            </button>
                            <span className="text-[10px] font-mono text-[#8E737B]">
                              {formatClock(msg.created_at)}
                            </span>
                          </div>
                          <div
                            className={`max-w-[82%] px-3.5 py-2.5 rounded-2xl text-sm leading-relaxed ${
                              isMine
                                ? 'bg-[#881337] text-white shadow-sm'
                                : 'glass-subtle text-[#1C1014] dark:text-zinc-100'
                            }`}
                          >
                            {msg.body}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <form
                  onSubmit={handleSendChat}
                  className="p-3 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    placeholder={`Message ${selectedGroup.name}...`}
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl glass-input focus:border-[#881337] text-sm focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!chatInput.trim() || isSendingChat}
                    className="min-h-[42px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Send</span>
                  </button>
                </form>
              </div>
            ) : (
              /* Members Directory Tab */
              <div className="glass-surface rounded-2xl p-4 sm:p-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedGroupMembers.map((m) => {
                    const resolved = membersMap[m.user_id];
                    const name = resolved?.display_name || m.member_name || 'ONEWALL Member';
                    const avatar = resolved?.avatar_url || m.member_avatar;
                    return (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl glass-subtle flex items-center justify-between gap-3"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(m.user_id)}
                          className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                        >
                          <UserAvatar
                            src={avatar}
                            name={name}
                            className="w-10 h-10 border border-black/[0.08] dark:border-white/[0.1] shrink-0"
                            fallbackClassName="bg-[#881337] text-white font-bold shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold truncate">{name}</p>
                            <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400">
                              {m.role === 'admin' ? 'GP Creator' : 'Member'}
                            </p>
                          </div>
                        </button>

                        {m.user_id !== user.id && onStartPrivateMessage && (
                          <button
                            type="button"
                            onClick={() => onStartPrivateMessage(m.user_id)}
                            aria-label={`Message ${name}`}
                            className="min-h-[38px] px-3 rounded-xl glass-subtle text-xs font-semibold hover:border-[#881337] cursor-pointer"
                          >
                            Message
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* ======================== DISCOVER / MY GROUPS DIRECTORY ======================== */
          <>
            <div className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
              <div className="space-y-1">
                <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight">
                  Groups &amp; Study Circles
                </h1>
                <p className="text-sm text-[#5C434B] dark:text-zinc-400">
                  Topic and class-based communities with private/public feeds, shared study notes, and live group chat.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void loadGroups(true)}
                  disabled={isRefreshing}
                  aria-label="Refresh study circles"
                  className="min-h-[42px] min-w-[42px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {isOwner && (
                  <button
                    type="button"
                    onClick={() => setShowSqlModal(true)}
                    className="min-h-[42px] px-3 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Database className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                    <span>SQL Setup</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Create Circle</span>
                </button>
              </div>
            </div>

            {/* Filter Bar */}
            <div className="glass-surface rounded-2xl p-4">
              <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
                {[
                  { id: 'all', label: `All Circles (${groups.length})` },
                  { id: 'joined', label: `My Circles (${myJoinedGroupIds.size})` },
                  ...GROUP_TOPICS.map((t) => ({ id: t, label: t })),
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                      filter === tab.id
                        ? 'bg-[#881337] text-white shadow-sm'
                        : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {isLoading ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {[0, 1, 2, 3].map((i) => (
                  <div
                    key={i}
                    className="h-56 rounded-2xl glass-surface opacity-70"
                  />
                ))}
              </div>
            ) : visibleGroups.length === 0 ? (
              <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
                <FolderOpen className="w-9 h-9 mx-auto text-[#881337]/70" aria-hidden="true" />
                <h2 className="font-serif text-xl font-semibold">No Study Circles Found</h2>
                <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
                  Start the first class group, coding club, or exam review circle to collaborate with peers.
                </p>
                <button
                  type="button"
                  onClick={() => setIsCreateOpen(true)}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
                >
                  Create a Circle
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                {visibleGroups.map((group) => {
                  const groupMembers = membersByGroup.get(group.id) ?? [];
                  const isJoined = myJoinedGroupIds.has(group.id);
                  return (
                    <div
                      key={group.id}
                      className="glass-surface rounded-2xl overflow-hidden h-full flex flex-col justify-between shadow-[0_1px_2px_rgba(28,16,20,0.05)] hover:border-[#C59BA6] transition-colors"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGroupId(group.id);
                            setInnerTab('feed');
                          }}
                          className={`relative w-full h-24 ${group.cover_url ? '' : `bg-gradient-to-r ${BANNER_STYLES[group.banner_tone]}`} p-4 flex flex-col justify-end text-left text-white cursor-pointer overflow-hidden`}
                        >
                          {group.cover_url && (
                            <div className="absolute inset-0 z-0">
                              <img
                                src={group.cover_url}
                                alt={group.name}
                                style={{ objectPosition: group.cover_position || '50% 50%' }}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent" />
                            </div>
                          )}
                          <span className="relative z-10 text-[11px] font-mono uppercase tracking-wider text-white/85 flex items-center gap-1">
                            {group.visibility === 'private' ? (
                              <Lock className="w-3 h-3" aria-hidden="true" />
                            ) : (
                              <Globe className="w-3 h-3" aria-hidden="true" />
                            )}
                            {group.topic}
                          </span>
                          <h2 className="relative z-10 font-serif text-lg font-bold truncate">
                            {group.name}
                          </h2>
                        </button>

                        <div className="p-4 space-y-2">
                          <ExpandableText
                            text={group.description || 'Study circle and shared resource community.'}
                            maxChars={100}
                            maxLines={2}
                            scrollMaxHeightClass="max-h-28"
                            className="text-xs text-[#4C3940] dark:text-zinc-300 leading-relaxed"
                          />
                          <p className="text-xs font-mono text-[#6B5058] dark:text-zinc-400 tabular-nums">
                            {groupMembers.length}{' '}
                            {groupMembers.length === 1 ? 'member' : 'members'} ·{' '}
                            {group.visibility === 'private' ? 'Private' : 'Public'}
                          </p>
                        </div>
                      </div>

                      <div className="px-4 pb-4 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedGroupId(group.id);
                            setInnerTab('feed');
                          }}
                          className="flex-1 min-h-[40px] px-3 rounded-xl glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/70 text-xs font-semibold cursor-pointer"
                        >
                          Open Circle
                        </button>
                        <button
                          type="button"
                          disabled={busyMembershipId === group.id}
                          onClick={() => void handleJoinOrLeave(group)}
                          className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                            isJoined
                              ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                              : 'bg-[#881337] hover:bg-[#6D102A] text-white'
                          }`}
                        >
                          {isJoined ? 'Joined' : 'Join'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* Create Group Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Study Circle"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateGroup}
            className="w-full max-w-lg glass-modal rounded-3xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold">Create Study Circle</h2>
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
              <div>
                <label className="block text-xs font-semibold mb-1">Circle Name *</label>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="e.g. CS 101 Midterm Prep"
                  className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Topic</label>
                  <select
                    value={newGroupTopic}
                    onChange={(e) => setNewGroupTopic(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    {GROUP_TOPICS.map((topic) => (
                      <option key={topic} value={topic}>
                        {topic}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Privacy</label>
                  <select
                    value={newGroupVisibility}
                    onChange={(e) => setNewGroupVisibility(e.target.value as GroupVisibility)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    <option value="public">Public (Anyone can view)</option>
                    <option value="private">Private (Members only feed)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Description</label>
                <textarea
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  rows={3}
                  placeholder="What does this group study or organize?"
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Cover Tone</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['maroon', 'emerald', 'indigo', 'amber'] as const).map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setNewGroupBanner(tone)}
                      className={`min-h-[38px] rounded-xl bg-gradient-to-r ${BANNER_STYLES[tone]} text-white text-xs font-semibold capitalize cursor-pointer ${
                        newGroupBanner === tone ? 'ring-2 ring-offset-2 ring-[#881337]' : 'opacity-80'
                      }`}
                    >
                      {tone}
                    </button>
                  ))}
                </div>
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
                disabled={!newGroupName.trim() || isCreatingGroup}
                className="min-h-[42px] px-5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {isCreatingGroup ? 'Creating...' : 'Create Circle'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* SQL Modal */}
      {isOwner && showSqlModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowSqlModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl glass-modal rounded-3xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold">Community Plus Supabase SQL</h2>
              <button
                type="button"
                onClick={() => setShowSqlModal(false)}
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <p className="text-xs text-[#5C434B] dark:text-zinc-400">
              Run this once in Supabase SQL Editor to persist Groups, Events, Profile Wall, Tutoring, and Anonymous Q&amp;A across all devices.
            </p>
            <pre className="p-3.5 rounded-xl bg-zinc-950 text-zinc-100 text-[11px] font-mono max-h-72 overflow-auto">
              {COMMUNITY_PLUS_SETUP_SQL}
            </pre>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(COMMUNITY_PLUS_SETUP_SQL);
                  setCopiedSql(true);
                  setTimeout(() => setCopiedSql(false), 2000);
                }}
                className="min-h-[40px] px-4 rounded-xl bg-[#881337] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedSql ? 'Copied SQL' : 'Copy SQL'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Group Cover Picker Modal */}
      {isCoverPickerOpen && selectedGroup && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setIsCoverPickerOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg glass-modal rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg font-bold">Change &amp; Adjust Group Cover</h2>
                <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                  Pick a photo, upload from your gallery, or drag the preview below to reposition it.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsCoverPickerOpen(false)}
                className="p-2 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Interactive Cover Position Preview */}
            {draftCoverUrl && (
              <div className="space-y-1.5">
                <div
                  onPointerDown={(e) => {
                    const rect = e.currentTarget.getBoundingClientRect();
                    e.currentTarget.setPointerCapture(e.pointerId);
                    modalDragCoverRef.current = {
                      pointerId: e.pointerId,
                      startX: e.clientX,
                      startY: e.clientY,
                      originX: draftCoverPosX,
                      originY: draftCoverPosY,
                      width: rect.width,
                      height: rect.height,
                    };
                  }}
                  onPointerMove={(e) => {
                    const drag = modalDragCoverRef.current;
                    if (!drag || drag.pointerId !== e.pointerId) return;
                    const dx = ((e.clientX - drag.startX) / Math.max(120, drag.width)) * -100;
                    const dy = ((e.clientY - drag.startY) / Math.max(80, drag.height)) * -100;
                    setDraftCoverPosX(Math.max(0, Math.min(100, drag.originX + dx)));
                    setDraftCoverPosY(Math.max(0, Math.min(100, drag.originY + dy)));
                  }}
                  onPointerUp={(e) => {
                    if (modalDragCoverRef.current?.pointerId === e.pointerId) {
                      modalDragCoverRef.current = null;
                    }
                  }}
                  onPointerCancel={(e) => {
                    if (modalDragCoverRef.current?.pointerId === e.pointerId) {
                      modalDragCoverRef.current = null;
                    }
                  }}
                  className="relative h-32 sm:h-36 w-full rounded-2xl overflow-hidden border border-black/10 dark:border-white/10 select-none touch-none cursor-grab active:cursor-grabbing"
                >
                  <img
                    src={draftCoverUrl}
                    alt="Cover preview"
                    draggable={false}
                    style={{
                      objectPosition: `${Math.round(draftCoverPosX)}% ${Math.round(draftCoverPosY)}%`,
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute bottom-2 left-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/60 text-white text-[11px] font-medium backdrop-blur-md pointer-events-none">
                    <Move className="w-3 h-3" aria-hidden="true" />
                    <span>Drag cover to reposition</span>
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs text-[#6B5058] dark:text-zinc-400">
                  <span className="font-mono tabular-nums">
                    Position: {Math.round(draftCoverPosX)}% {Math.round(draftCoverPosY)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftCoverPosX(50);
                      setDraftCoverPosY(50);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-300 hover:underline cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Center</span>
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isUpdatingGroupCover}
                  onClick={() => groupCoverInputRef.current?.click()}
                  className="min-h-[40px] px-4 rounded-xl glass-subtle text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingGroupCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Upload from Gallery</span>
                </button>

                {(draftCoverUrl || selectedGroup.cover_url) && (
                  <button
                    type="button"
                    disabled={isUpdatingGroupCover}
                    onClick={() => void handleApplyGroupCoverUrl('', '50% 50%')}
                    className="min-h-[40px] px-3.5 rounded-xl glass-subtle text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    Reset to Color
                  </button>
                )}
              </div>

              {draftCoverUrl && (
                <button
                  type="button"
                  disabled={isUpdatingGroupCover}
                  onClick={() =>
                    void handleApplyGroupCoverUrl(
                      draftCoverUrl,
                      formatCoverPosition(draftCoverPosX, draftCoverPosY),
                    )
                  }
                  className="min-h-[40px] px-4 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isUpdatingGroupCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>Save Cover</span>
                </button>
              )}
            </div>

            <div className="border-t border-black/[0.06] dark:border-white/[0.08] pt-3 flex-1 min-h-0 overflow-y-auto space-y-2.5">
              <p className="text-xs font-semibold text-[#5C434B] dark:text-zinc-300">
                Your ONEWALL Photos
              </p>
              {isLoadingPhotosForCover ? (
                <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#5C434B] dark:text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-[#881337]" aria-hidden="true" />
                  <span>Loading your photos...</span>
                </div>
              ) : myPhotosForCover.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#5C434B] dark:text-zinc-400 glass-subtle rounded-2xl">
                  No uploaded photos yet. Use "Upload from Gallery" above to set a cover.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  {myPhotosForCover.map((photo) => {
                    const isSelected = draftCoverUrl === photo.image_url;
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        disabled={isUpdatingGroupCover}
                        onClick={() => {
                          setDraftCoverUrl(photo.image_url);
                          setDraftCoverPosX(50);
                          setDraftCoverPosY(50);
                        }}
                        className={`relative aspect-[16/10] rounded-xl overflow-hidden border transition-all cursor-pointer group ${
                          isSelected
                            ? 'border-[#881337] ring-2 ring-[#881337]'
                            : 'border-black/[0.08] dark:border-white/[0.1] hover:ring-2 hover:ring-[#881337]'
                        }`}
                      >
                        <img
                          src={photo.image_url}
                          alt={photo.caption || 'Photo'}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
