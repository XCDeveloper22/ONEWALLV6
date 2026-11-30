import type { User } from '@supabase/supabase-js';
import {
  Bookmark,
  Check,
  Copy,
  Database,
  ExternalLink,
  Folder,
  FolderPlus,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useMemo, useState } from 'react';
import {
  createSavedCollection,
  deleteSavedCollection,
  FEATURES_SETUP_SQL,
  moveSavedItemToCollection,
  renameSavedCollection,
  saveItem,
  unsaveItemById,
} from '../services/featuresService';
import {
  COLLECTION_DESC_MAX,
  COLLECTION_NAME_MAX,
  SAVED_FOLDER_COLORS,
  type SavedCollectionRecord,
  type SavedFolderColor,
  type SavedItemRecord,
  type SavedItemType,
} from '../types/features';
import { RichTextWithMentions } from './RichTextWithMentions';
import { useToast } from './ToastProvider';

interface SavedPostsViewProps {
  user: User;
  collections: SavedCollectionRecord[];
  items: SavedItemRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  cloudReady: boolean;
  onRefresh: () => void;
  onCollectionCreated: (col: SavedCollectionRecord) => void;
  onCollectionRenamed: (id: string, name: string) => void;
  onCollectionDeleted: (id: string) => void;
  onItemSaved: (item: SavedItemRecord) => void;
  onItemMoved: (itemId: string, collectionId: string | null) => void;
  onItemUnsaved: (itemId: string) => void;
  onOpenOriginal: (item: SavedItemRecord) => void;
}

const ITEM_TYPE_LABELS: Record<SavedItemType | 'all', string> = {
  all: 'All Types',
  feed: 'Feed Posts',
  announcement: 'Announcements',
  confession: 'Confessions',
  poll: 'Polls',
  idea: 'Ideas',
  market: 'Market',
  'lost-found': 'Lost & Found',
  note: 'Private Notes',
};

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];

function formatDate(iso: string): string {
  if (!iso) return 'Just now';
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return 'Just now';
  }
}

export function SavedPostsView({
  user,
  collections,
  items,
  isLoading,
  isRefreshing,
  cloudReady,
  onRefresh,
  onCollectionCreated,
  onCollectionRenamed,
  onCollectionDeleted,
  onItemSaved,
  onItemMoved,
  onItemUnsaved,
  onOpenOriginal,
}: SavedPostsViewProps) {
  const { showToast } = useToast();
  const [activeCollectionId, setActiveCollectionId] = useState<'all' | 'unfiled' | string>('all');
  const [typeFilter, setTypeFilter] = useState<SavedItemType | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderDesc, setNewFolderDesc] = useState('');
  const [newFolderColor, setNewFolderColor] = useState<SavedFolderColor>('maroon');
  const [isSubmittingFolder, setIsSubmittingFolder] = useState(false);

  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');

  const [isQuickNoteOpen, setIsQuickNoteOpen] = useState(false);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteExcerpt, setNoteExcerpt] = useState('');
  const [noteType, setNoteType] = useState<'note' | 'announcement'>('note');
  const [isSavingNote, setIsSavingNote] = useState(false);

  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showSqlModal, setShowSqlModal] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);

  const collectionMap = useMemo(() => {
    const map: Record<string, SavedCollectionRecord> = {};
    for (const c of collections) map[c.id] = c;
    return map;
  }, [collections]);

  const activeCollection =
    activeCollectionId !== 'all' && activeCollectionId !== 'unfiled'
      ? collectionMap[activeCollectionId] ?? null
      : null;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (activeCollectionId === 'unfiled' && item.collection_id !== null) return false;
      if (
        activeCollectionId !== 'all' &&
        activeCollectionId !== 'unfiled' &&
        item.collection_id !== activeCollectionId
      ) {
        return false;
      }
      if (typeFilter !== 'all' && item.item_type !== typeFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.excerpt.toLowerCase().includes(q) ||
        item.author_label.toLowerCase().includes(q) ||
        ITEM_TYPE_LABELS[item.item_type].toLowerCase().includes(q)
      );
    });
  }, [items, activeCollectionId, typeFilter, searchQuery]);

  const unfiledCount = useMemo(
    () => items.filter((i) => !i.collection_id).length,
    [items],
  );

  const hasActiveFilters =
    Boolean(searchQuery.trim()) || typeFilter !== 'all' || activeCollectionId !== 'all';

  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmittingFolder || !newFolderName.trim()) return;
    setIsSubmittingFolder(true);
    setErrorBanner(null);
    try {
      const created = await createSavedCollection({
        userId: user.id,
        name: newFolderName,
        description: newFolderDesc,
        color: newFolderColor,
      });
      setNewFolderName('');
      setNewFolderDesc('');
      setIsCreatingFolder(false);
      setActiveCollectionId(created.id);
      onCollectionCreated(created);
      showToast({
        type: 'success',
        title: 'Folder created',
        message: `"${created.name}" is ready for your bookmarks.`,
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to create collection.');
    } finally {
      setIsSubmittingFolder(false);
    }
  }

  async function handleRenameFolder(id: string) {
    if (!editingFolderName.trim()) return;
    try {
      await renameSavedCollection(id, user.id, editingFolderName);
      onCollectionRenamed(id, editingFolderName.trim());
      setEditingFolderId(null);
      showToast({ type: 'success', title: 'Folder renamed' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to rename folder.');
    }
  }

  async function handleDeleteFolder(id: string) {
    try {
      await deleteSavedCollection(id, user.id);
      if (activeCollectionId === id) setActiveCollectionId('all');
      onCollectionDeleted(id);
      showToast({ type: 'info', title: 'Folder deleted', message: 'Items moved to Unsorted.' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to delete folder.');
    }
  }

  async function handleMoveItem(itemId: string, targetCollectionId: string | null) {
    try {
      await moveSavedItemToCollection(itemId, user.id, targetCollectionId);
      onItemMoved(itemId, targetCollectionId);
      showToast({
        type: 'success',
        title: targetCollectionId ? 'Moved to folder' : 'Moved to Unsorted',
      });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to move saved item.');
    }
  }

  async function handleUnsave(itemId: string) {
    try {
      await unsaveItemById(itemId, user.id);
      onItemUnsaved(itemId);
      showToast({ type: 'info', title: 'Removed from Saved' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to remove saved item.');
    }
  }

  async function handleSaveQuickNote(e: React.FormEvent) {
    e.preventDefault();
    if (isSavingNote || (!noteTitle.trim() && !noteExcerpt.trim())) return;
    setIsSavingNote(true);
    setErrorBanner(null);
    try {
      const targetCol =
        activeCollectionId !== 'all' && activeCollectionId !== 'unfiled'
          ? activeCollectionId
          : null;
      const saved = await saveItem(user.id, {
        item_type: noteType,
        source_id: `${noteType}-${Date.now()}`,
        title: noteTitle.trim() || (noteType === 'announcement' ? 'Saved Announcement' : 'Private Note'),
        excerpt: noteExcerpt.trim(),
        author_label: 'Saved by You',
        collection_id: targetCol,
      });
      setNoteTitle('');
      setNoteExcerpt('');
      setIsQuickNoteOpen(false);
      onItemSaved(saved);
      showToast({ type: 'success', title: 'Saved to your collection' });
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setIsSavingNote(false);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(FEATURES_SETUP_SQL);
      setCopiedSql(true);
      showToast({ type: 'success', title: 'SQL copied to clipboard' });
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-[#F4EAEE] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100">
      {/* Facebook Saved Left Sidebar: Private Collections & Folders */}
      <aside className="w-full lg:w-80 xl:w-[340px] lg:shrink-0 bg-white dark:bg-zinc-900 border-b lg:border-b-0 lg:border-r border-[#E7D5DA] dark:border-zinc-800 p-4 sm:p-5 space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C1014] dark:text-zinc-100">
              Saved
            </h1>
            <p className="mt-0.5 inline-flex items-center gap-1.5 text-xs sm:text-sm text-[#6B5058] dark:text-zinc-400">
              <Lock className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span className="tabular-nums">Private to you · {items.length} saved</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing}
            aria-label="Refresh saved posts"
            className="w-10 h-10 rounded-full bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 text-[#4C0519] dark:text-zinc-200 inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RefreshCw
              className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-400' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>

        <div className="relative">
          <Search
            className="w-4 h-4 text-[#7A6169] dark:text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved posts, ideas, listings..."
            aria-label="Search saved items"
            className="w-full pl-9 pr-4 py-2.5 min-h-[42px] text-sm bg-[#F7EFF2] dark:bg-zinc-950 border border-transparent dark:border-zinc-800 focus:border-[#881337] focus:bg-white dark:focus:bg-zinc-900 focus:outline-none rounded-full text-[#1C1014] dark:text-zinc-100 placeholder:text-[#7A6169] dark:placeholder:text-zinc-500"
          />
        </div>

        {/* All Saved & Unfiled */}
        <div className="space-y-1 pt-1 border-t border-[#F3E8EB] dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveCollectionId('all')}
            className={`w-full px-3 py-2.5 min-h-[42px] rounded-xl flex items-center justify-between gap-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeCollectionId === 'all'
                ? 'bg-[#F7EFF2] dark:bg-rose-950/35 text-[#881337] dark:text-rose-300'
                : 'text-[#2D141B] dark:text-zinc-200 hover:bg-[#FCF9FA] dark:hover:bg-zinc-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Bookmark className="w-4 h-4 text-[#881337] dark:text-rose-400" aria-hidden="true" />
              <span>All Saved Items</span>
            </span>
            <span className="text-xs font-mono font-bold text-[#6B5058] dark:text-zinc-400 tabular-nums">
              {items.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveCollectionId('unfiled')}
            className={`w-full px-3 py-2.5 min-h-[42px] rounded-xl flex items-center justify-between gap-2 text-sm font-semibold transition-colors cursor-pointer ${
              activeCollectionId === 'unfiled'
                ? 'bg-[#F7EFF2] dark:bg-rose-950/35 text-[#881337] dark:text-rose-300'
                : 'text-[#5C434B] dark:text-zinc-300 hover:bg-[#FCF9FA] dark:hover:bg-zinc-800/70'
            }`}
          >
            <span className="flex items-center gap-2.5">
              <Folder className="w-4 h-4" aria-hidden="true" />
              <span>General / Unsorted</span>
            </span>
            <span className="text-xs font-mono font-bold text-[#6B5058] dark:text-zinc-400 tabular-nums">
              {unfiledCount}
            </span>
          </button>
        </div>

        {/* Private Collections / Folders */}
        <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800 space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-xs font-bold uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
              Private Folders ({collections.length})
            </span>
            <button
              type="button"
              onClick={() => setIsCreatingFolder((prev) => !prev)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#881337] dark:text-rose-400 hover:text-[#4C0519] dark:hover:text-rose-300 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>New Folder</span>
            </button>
          </div>

          <AnimatePresence>
            {isCreatingFolder && (
              <motion.form
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                onSubmit={handleCreateFolder}
                className="p-3 bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl space-y-2.5"
              >
                <input
                  type="text"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value.slice(0, COLLECTION_NAME_MAX))}
                  placeholder="Folder name (e.g., Study Guides, Dorm Gear)"
                  className="w-full px-3 py-2 min-h-[38px] text-sm bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg focus:border-[#881337] focus:outline-none text-[#1C1014] dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={newFolderDesc}
                  onChange={(e) => setNewFolderDesc(e.target.value.slice(0, COLLECTION_DESC_MAX))}
                  placeholder="Optional note..."
                  className="w-full px-3 py-1.5 min-h-[34px] text-xs bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg focus:border-[#881337] focus:outline-none text-[#1C1014] dark:text-zinc-100"
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {SAVED_FOLDER_COLORS.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setNewFolderColor(c.id)}
                        aria-label={`Color ${c.label}`}
                        className={`w-5 h-5 rounded-full ${c.dotClass} cursor-pointer ${
                          newFolderColor === c.id ? 'ring-2 ring-offset-2 dark:ring-offset-zinc-950 ring-[#881337]' : 'opacity-70'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsCreatingFolder(false)}
                      className="px-2.5 py-1 text-xs text-[#5C434B] dark:text-zinc-400 cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingFolder || !newFolderName.trim()}
                      className="px-3 py-1.5 text-xs font-semibold text-white bg-[#881337] rounded-lg cursor-pointer disabled:opacity-50"
                    >
                      Create
                    </button>
                  </div>
                </div>
              </motion.form>
            )}
          </AnimatePresence>

          <div className="space-y-1">
            {collections.map((col) => {
              const active = activeCollectionId === col.id;
              const count = items.filter((i) => i.collection_id === col.id).length;
              const colorMeta =
                SAVED_FOLDER_COLORS.find((c) => c.id === col.color) ?? SAVED_FOLDER_COLORS[0];

              if (editingFolderId === col.id) {
                return (
                  <div key={col.id} className="flex items-center gap-1.5 p-1">
                    <input
                      type="text"
                      value={editingFolderName}
                      onChange={(e) =>
                        setEditingFolderName(e.target.value.slice(0, COLLECTION_NAME_MAX))
                      }
                      className="flex-1 px-2.5 py-1.5 text-xs bg-white dark:bg-zinc-950 border border-[#881337] rounded-lg focus:outline-none text-[#1C1014] dark:text-zinc-100"
                    />
                    <button
                      type="button"
                      onClick={() => void handleRenameFolder(col.id)}
                      className="px-2 py-1.5 text-xs font-semibold text-white bg-[#881337] rounded-lg cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingFolderId(null)}
                      className="p-1.5 text-[#5C434B] dark:text-zinc-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              }

              return (
                <div
                  key={col.id}
                  className={`group flex items-center justify-between gap-1 px-3 py-2 min-h-[42px] rounded-xl transition-colors ${
                    active
                      ? 'bg-[#F7EFF2] dark:bg-rose-950/35 text-[#881337] dark:text-rose-300'
                      : 'hover:bg-[#FCF9FA] dark:hover:bg-zinc-800/70 text-[#2D141B] dark:text-zinc-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveCollectionId(col.id)}
                    className="flex-1 min-w-0 flex items-center gap-2.5 text-left text-sm font-semibold cursor-pointer"
                  >
                    <span
                      className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorMeta.dotClass}`}
                      aria-hidden="true"
                    />
                    <span className="truncate">{col.name}</span>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingFolderId(col.id);
                        setEditingFolderName(col.name);
                      }}
                      aria-label={`Rename ${col.name}`}
                      className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 p-1 text-[#6B5058] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white cursor-pointer transition-opacity"
                    >
                      <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteFolder(col.id)}
                      aria-label={`Delete ${col.name}`}
                      className="opacity-100 lg:opacity-0 lg:group-hover:opacity-100 lg:focus-within:opacity-100 p-1 text-[#6B5058] dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer transition-opacity"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                    <span className="text-xs font-mono font-bold text-[#6B5058] dark:text-zinc-400 tabular-nums ml-1">
                      {count}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Content Type Filters */}
        <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800 space-y-2">
          <p className="hidden lg:block px-1 text-xs font-bold uppercase tracking-wide text-[#6B5058] dark:text-zinc-400">
            Content Type
          </p>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(ITEM_TYPE_LABELS) as Array<SavedItemType | 'all'>).map((t) => {
              const active = typeFilter === t;
              return (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTypeFilter(t)}
                  className={`px-2.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#4C0519] dark:bg-[#881337] text-white'
                      : 'bg-[#F7EFF2] dark:bg-zinc-800 text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  {ITEM_TYPE_LABELS[t]}
                </button>
              );
            })}
          </div>
        </div>

        {!cloudReady && (
          <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setShowSqlModal(true)}
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 min-h-[38px] text-xs font-semibold text-[#881337] dark:text-rose-300 bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#ECDCE1] dark:hover:bg-zinc-700 rounded-xl transition-colors cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Enable Multi-User Cloud SQL</span>
            </button>
          </div>
        )}
      </aside>

      {/* Right Saved Items Workspace */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-4 sm:p-6 space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="px-4 py-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl text-sm text-red-700 dark:text-red-300"
          >
            {errorBanner}
          </div>
        )}

        {/* Active Collection Header Bar */}
        <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-[#1C1014] dark:text-zinc-100">
                {activeCollection
                  ? activeCollection.name
                  : activeCollectionId === 'unfiled'
                    ? 'General / Unsorted'
                    : 'All Saved Items'}
              </h2>
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#6B5058] dark:text-zinc-400">
                <Lock className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                <span>Private</span>
              </span>
            </div>
            {activeCollection?.description && (
              <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 mt-0.5">
                {activeCollection.description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={() => setIsQuickNoteOpen((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-[#881337] dark:text-rose-300 bg-[#881337]/12 dark:bg-rose-950/40 hover:bg-[#881337]/18 dark:hover:bg-rose-950/60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Save Private Note / Announcement</span>
          </button>
        </div>

        {/* Optional Quick Save Note / Announcement Drawer */}
        <AnimatePresence>
          {isQuickNoteOpen && (
            <motion.form
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              onSubmit={handleSaveQuickNote}
              className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 sm:p-5 space-y-3 shadow-[0_1px_2px_rgba(28,16,20,0.06)]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                  Save Custom Note or Announcement
                </h3>
                <div className="flex items-center gap-1 p-1 bg-[#F7EFF2] dark:bg-zinc-800 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setNoteType('note')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      noteType === 'note'
                        ? 'bg-white dark:bg-zinc-950 text-[#881337] dark:text-rose-300 shadow-xs'
                        : 'text-[#5C434B] dark:text-zinc-400'
                    }`}
                  >
                    Private Note
                  </button>
                  <button
                    type="button"
                    onClick={() => setNoteType('announcement')}
                    className={`px-3 py-1 text-xs font-semibold rounded-md cursor-pointer ${
                      noteType === 'announcement'
                        ? 'bg-white dark:bg-zinc-950 text-[#881337] dark:text-rose-300 shadow-xs'
                        : 'text-[#5C434B] dark:text-zinc-400'
                    }`}
                  >
                    Announcement
                  </button>
                </div>
              </div>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                placeholder="Title (e.g., Midterm Schedule or Scholarship Deadline)"
                className="w-full px-3.5 py-2.5 min-h-[42px] text-sm bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl focus:border-[#881337] focus:outline-none text-[#1C1014] dark:text-zinc-100"
              />
              <textarea
                value={noteExcerpt}
                onChange={(e) => setNoteExcerpt(e.target.value)}
                rows={2}
                placeholder="Details, reminders, or useful links..."
                className="w-full px-3.5 py-2 text-sm bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl focus:border-[#881337] focus:outline-none resize-none text-[#1C1014] dark:text-zinc-100"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsQuickNoteOpen(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-[#5C434B] dark:text-zinc-300 bg-[#F7EFF2] dark:bg-zinc-800 rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingNote || (!noteTitle.trim() && !noteExcerpt.trim())}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {isSavingNote ? 'Saving...' : 'Save to Collection'}
                </button>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Saved Items Grid */}
        {isLoading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl px-6 py-14 text-center shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
            <div className="w-12 h-12 rounded-full bg-[#FFF1F2] dark:bg-rose-950/50 border border-[#FECDD3] dark:border-rose-900 flex items-center justify-center mx-auto mb-4">
              <Bookmark className="w-6 h-6 text-[#881337] dark:text-rose-400" aria-hidden="true" />
            </div>
            <h3 className="text-xl font-bold text-[#1C1014] dark:text-zinc-100 mb-1.5">
              {items.length === 0 ? 'Nothing saved yet' : 'No matching saved items'}
            </h3>
            <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
              {items.length === 0 ? (
                <>
                  Tap the <strong className="text-[#1C1014] dark:text-zinc-200">Save</strong> button on any Feed post,
                  Confession, Poll, Idea, Market listing, or Lost &amp; Found post to organize it here in
                  your private folders.
                </>
              ) : (
                'No items match the current folder, content type, or search query.'
              )}
            </p>
            {hasActiveFilters && items.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setTypeFilter('all');
                  setActiveCollectionId('all');
                }}
                className="mt-4 px-4 py-2 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 hover:bg-[#EFE2E6] dark:hover:bg-zinc-700 text-xs font-semibold text-[#881337] dark:text-rose-300 cursor-pointer transition-colors"
              >
                Reset filters
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 pb-8">
            <AnimatePresence initial={false}>
              {filteredItems.map((item) => {
                const folder = item.collection_id ? collectionMap[item.collection_id] : null;
                return (
                  <motion.article
                    key={item.id}
                    layout="position"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.98 }}
                    transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                    className="bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-xl p-4 flex flex-col justify-between gap-3 shadow-[0_1px_2px_rgba(28,16,20,0.06)]"
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      {item.thumbnail_url ? (
                        <img
                          src={item.thumbnail_url}
                          alt={item.title}
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl object-cover border border-[#E7D5DA] dark:border-zinc-800 shrink-0 bg-zinc-100 dark:bg-zinc-800"
                        />
                      ) : (
                        <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-[#F7EFF2] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 text-[#881337] dark:text-rose-400 flex flex-col items-center justify-center gap-1 shrink-0 text-center px-2">
                          <Bookmark className="w-5 h-5" aria-hidden="true" />
                          <span className="text-[11px] font-semibold leading-tight">
                            {ITEM_TYPE_LABELS[item.item_type]}
                          </span>
                        </div>
                      )}

                      <div className="flex-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5 text-[13px] text-[#6B5058] dark:text-zinc-400">
                          <span className="font-semibold text-[#881337] dark:text-rose-400">
                            {ITEM_TYPE_LABELS[item.item_type]}
                          </span>
                          {item.author_label && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate max-w-[160px]">{item.author_label}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Saved {formatDate(item.created_at)}</span>
                        </div>

                        <h3 className="mt-1 text-[16px] font-bold text-[#1C1014] dark:text-zinc-100 line-clamp-1">
                          {item.title}
                        </h3>
                        {item.excerpt && (
                          <p className="mt-0.5 text-[15px] leading-[1.42] text-[#5C434B] dark:text-zinc-400 line-clamp-2 break-words">
                            <RichTextWithMentions text={item.excerpt} />
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-[#F3E8EB] dark:border-zinc-800">
                      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                        {item.item_type !== 'note' && item.item_type !== 'announcement' && (
                          <button
                            type="button"
                            onClick={() => onOpenOriginal(item)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-[13px] font-semibold text-white bg-[#881337] hover:bg-[#4C0519] rounded-lg cursor-pointer shrink-0"
                          >
                            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Open</span>
                          </button>
                        )}

                        <select
                          value={item.collection_id ?? ''}
                          onChange={(e) =>
                            void handleMoveItem(item.id, e.target.value || null)
                          }
                          aria-label="Move to folder"
                          className="px-2.5 py-1.5 min-h-[34px] text-[13px] font-medium bg-[#F7EFF2] dark:bg-zinc-800 border border-[#E7D5DA] dark:border-zinc-700 rounded-lg text-[#1C1014] dark:text-zinc-100 focus:outline-none cursor-pointer max-w-[160px]"
                        >
                          <option value="">
                            {folder ? 'Move to: Unsorted' : 'Folder: Unsorted'}
                          </option>
                          {collections.map((col) => (
                            <option key={col.id} value={col.id}>
                              {col.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <button
                        type="button"
                        onClick={() => void handleUnsave(item.id)}
                        aria-label="Remove from saved"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[34px] text-[13px] font-semibold text-[#5C434B] dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 bg-[#FCF9FA] dark:bg-zinc-950 border border-[#E7D5DA] dark:border-zinc-800 rounded-lg cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}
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
              className="max-w-xl w-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xl text-[#1C1014] dark:text-zinc-100"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#1C1014] dark:text-zinc-100">
                    Sync Private Saved Collections in Supabase
                  </h2>
                  <p className="text-xs sm:text-sm text-[#5C434B] dark:text-zinc-400 mt-1">
                    Run this SQL once in Supabase SQL Editor to store your private folders and saved posts across devices.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSqlModal(false)}
                  aria-label="Close modal"
                  className="p-2 text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-white rounded-lg cursor-pointer"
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
