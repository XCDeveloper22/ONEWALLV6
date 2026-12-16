import type { User } from '@supabase/supabase-js';
import {
  AlertCircle,
  Bookmark,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  MapPin,
  Phone,
  Plus,
  RefreshCw,
  ShoppingBag,
  Store,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { isOwnerEmail } from '../lib/identity';
import { uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
import {
  createMarketplaceItem,
  deleteMarketplaceItem,
  MARKETPLACE_SETUP_SQL,
  type MarketplaceSetupReason,
  updateMarketplaceStatus,
} from '../services/marketplaceService';
import { findBlockedWordMatch } from '../services/moderationService';
import type { VerificationMap } from '../services/verificationService';
import { MAX_FEED_MEDIA_COUNT } from '../types/feed';
import type { SaveItemInput } from '../types/features';
import {
  MARKETPLACE_CATEGORIES,
  MARKETPLACE_CONDITIONS,
  MARKETPLACE_CONTACT_MAX,
  MARKETPLACE_LOCATION_MAX,
  MARKETPLACE_TITLE_MAX,
  type MarketplaceCategory,
  type MarketplaceCondition,
  type MarketplaceFilterMode,
  type MarketplaceItemRecord,
  type MarketplaceStatus,
} from '../types/marketplace';
import { AdSenseUnit } from './AdSenseUnit';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { UserBadges } from './RoleBadge';

interface MarketplaceViewProps {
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
  items: MarketplaceItemRecord[];
  isLoading: boolean;
  isRefreshing: boolean;
  setupReason: MarketplaceSetupReason | null;
  errorBanner: string | null;
  filterMode: MarketplaceFilterMode;
  searchQuery: string;
  selectedItemId: string | null;
  onFilterChange: (mode: MarketplaceFilterMode) => void;
  onSelectItem: (id: string | null) => void;
  onRefresh: () => void;
  onRetrySetup: () => void;
  onItemCreated: (item: MarketplaceItemRecord) => void;
  onItemDeleted: (id: string) => void;
  onStatusChanged: (id: string, nextStatus: MarketplaceStatus) => void;
  onServiceError: (err: unknown) => void;
  onOpenVerifyModal: () => void;
  savedSourceIds?: Set<string>;
  onToggleSave?: (input: SaveItemInput) => void;
}

interface StagedPhoto {
  id: string;
  file: File;
  previewUrl: string;
}

const EASE_OUT_EXPO: [number, number, number, number] = [0.16, 1, 0.3, 1];
const SAVED_STORAGE_KEY = 'onewall_saved_market_items';

function formatPrice(price: number, currency: 'PHP' | 'USD'): string {
  if (!price || price <= 0) return 'Free';
  const symbol = currency === 'USD' ? '$' : '₱';
  const formatted = new Intl.NumberFormat('en-US', {
    maximumFractionDigits: price % 1 === 0 ? 0 : 2,
  }).format(price);
  return `${symbol}${formatted}`;
}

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

export function MarketplaceView({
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
  items,
  isLoading,
  isRefreshing,
  setupReason,
  errorBanner,
  filterMode,
  searchQuery,
  selectedItemId,
  onFilterChange,
  onSelectItem,
  onRefresh,
  onRetrySetup,
  onItemCreated,
  onItemDeleted,
  onStatusChanged,
  onServiceError,
  onOpenVerifyModal,
  savedSourceIds,
  onToggleSave,
}: MarketplaceViewProps) {
  const [selectedCategory, setSelectedCategory] = useState<MarketplaceCategory | 'All'>('All');
  const [isComposerOpen, setIsComposerOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [priceInput, setPriceInput] = useState('');
  const [currency, setCurrency] = useState<'PHP' | 'USD'>('PHP');
  const [category, setCategory] = useState<MarketplaceCategory>('Textbooks');
  const [condition, setCondition] = useState<MarketplaceCondition>('Good');
  const [pickupLocation, setPickupLocation] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [description, setDescription] = useState('');
  const [photos, setPhotos] = useState<StagedPhoto[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [savedIds, setSavedIds] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });

  const [detailItemId, setDetailItemId] = useState<string | null>(null);
  const [detailImageIndex, setDetailImageIndex] = useState(0);
  const [copiedContactId, setCopiedContactId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [copiedSql, setCopiedSql] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const photoInputRef = useRef<HTMLInputElement>(null);
  const photosRef = useRef<StagedPhoto[]>([]);
  photosRef.current = photos;

  useEffect(() => {
    return () => {
      for (const p of photosRef.current) {
        URL.revokeObjectURL(p.previewUrl);
      }
    };
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage errors
    }
  }, [savedIds]);

  useEffect(() => {
    if (selectedItemId && items.some((i) => i.id === selectedItemId)) {
      setDetailItemId(selectedItemId);
      setDetailImageIndex(0);
    }
  }, [selectedItemId, items]);

  useEffect(() => {
    if (!detailItemId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setDetailItemId(null);
        onSelectItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailItemId, onSelectItem]);

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (filterMode === 'available' && item.status === 'sold') return false;
      if (filterMode === 'sold' && item.status !== 'sold') return false;
      if (
        filterMode === 'saved' &&
        !(savedSourceIds ? savedSourceIds.has(`market:${item.id}`) : savedSet.has(item.id))
      ) {
        return false;
      }
      if (filterMode === 'mine' && item.user_id !== user.id) return false;
      if (selectedCategory !== 'All' && item.category !== selectedCategory) return false;
      if (!q) return true;
      const resolvedSellerName =
        item.user_id === user.id
          ? displayName
          : membersMap?.[item.user_id]?.display_name?.trim() || item.seller_name;
      return (
        item.title.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.pickup_location.toLowerCase().includes(q) ||
        resolvedSellerName.toLowerCase().includes(q)
      );
    });
  }, [items, filterMode, selectedCategory, searchQuery, savedSet, savedSourceIds, user.id, displayName, membersMap]);

  const detailItem = useMemo(
    () => items.find((item) => item.id === detailItemId) ?? null,
    [items, detailItemId],
  );

  const availableCount = useMemo(
    () => items.filter((item) => item.status !== 'sold').length,
    [items],
  );
  const soldCount = useMemo(
    () => items.filter((item) => item.status === 'sold').length,
    [items],
  );

  function toggleSaved(id: string) {
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
    const target = items.find((i) => i.id === id);
    if (target && onToggleSave) {
      const thumb = target.media.find((m) => m.type === 'image')?.url ?? '';
      onToggleSave({
        item_type: 'market',
        source_id: target.id,
        title: `${target.title} (${formatPrice(target.price, target.currency)})`,
        excerpt: target.description || `${target.category} · ${target.condition}`,
        author_label:
          target.user_id === user.id
            ? displayName
            : membersMap?.[target.user_id]?.display_name?.trim() || target.seller_name || 'Seller',
        thumbnail_url: thumb,
      });
    }
  }

  function handleAddPhotos(fileList: FileList | null) {
    if (!fileList) return;
    setFormError(null);
    const slots = MAX_FEED_MEDIA_COUNT - photos.length;
    if (slots <= 0) {
      setFormError(`Up to ${MAX_FEED_MEDIA_COUNT} photos allowed per listing.`);
      return;
    }

    const next: StagedPhoto[] = [];
    for (const file of Array.from(fileList).slice(0, slots)) {
      const check = validateFeedFile(file);
      if ('error' in check) {
        setFormError(check.error);
        continue;
      }
      if (check.type !== 'image') {
        setFormError(`"${file.name}" is not a photo file.`);
        continue;
      }
      next.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        file,
        previewUrl: URL.createObjectURL(file),
      });
    }
    if (next.length > 0) {
      setPhotos((prev) => [...prev, ...next]);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isSubmitting) return;
    if (!isOwner && readOnlyMode?.enabled) {
      setFormError(readOnlyMode.message || 'Community is currently in read-only mode.');
      return;
    }
    if (!title.trim()) {
      setFormError('Please enter what you are selling or offering.');
      return;
    }
    if (!isOwner && blockedWords.length > 0) {
      const blockedMatch = findBlockedWordMatch(
        [title, description, pickupLocation, contactInfo].join(' '),
        blockedWords,
      );
      if (blockedMatch) {
        setFormError(`Listing blocked by keyword filter ("${blockedMatch}").`);
        return;
      }
    }

    const numericPrice = priceInput.trim() === '' ? 0 : Number(priceInput.trim());
    if (!Number.isFinite(numericPrice) || numericPrice < 0) {
      setFormError('Please enter a valid price (or leave blank for Free).');
      return;
    }

    setIsSubmitting(true);
    setFormError(null);

    try {
      const uploaded =
        photos.length > 0
          ? await uploadFeedMediaFiles(
              user.id,
              photos.map((p) => p.file),
            )
          : [];

      const safeContact = isOwnerEmail(contactInfo) ? '' : contactInfo;

      const created = await createMarketplaceItem({
        userId: user.id,
        sellerName: displayName,
        sellerAvatar: avatarUrl ?? '',
        sellerIsOwner: isOwner,
        sellerIsVerified: isVerified,
        title,
        price: numericPrice,
        currency,
        category,
        condition,
        description,
        pickupLocation,
        contactInfo: safeContact,
        media: uploaded,
      });

      for (const p of photos) {
        URL.revokeObjectURL(p.previewUrl);
      }
      setPhotos([]);
      setTitle('');
      setPriceInput('');
      setPickupLocation('');
      setDescription('');
      setIsComposerOpen(false);
      onItemCreated(created);
    } catch (err) {
      if (err instanceof Error && err.name === 'MarketplaceSetupError') {
        onServiceError(err);
      } else {
        setFormError(err instanceof Error ? err.message : 'Failed to publish listing.');
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleStatusChange(item: MarketplaceItemRecord, nextStatus: MarketplaceStatus) {
    onStatusChanged(item.id, nextStatus);
    try {
      await updateMarketplaceStatus(item.id, nextStatus);
    } catch (err) {
      onStatusChanged(item.id, item.status);
      onServiceError(err);
    }
  }

  async function handleDelete(item: MarketplaceItemRecord) {
    if (deletingId) return;
    setDeletingId(item.id);
    try {
      await deleteMarketplaceItem(item);
      setConfirmDeleteId(null);
      if (detailItemId === item.id) {
        setDetailItemId(null);
        onSelectItem(null);
      }
      onItemDeleted(item.id);
    } catch (err) {
      onServiceError(err);
    } finally {
      setDeletingId(null);
    }
  }

  async function handleCopyContact(itemId: string, contact: string) {
    try {
      await navigator.clipboard.writeText(contact);
      setCopiedContactId(itemId);
      window.setTimeout(() => setCopiedContactId(null), 1800);
    } catch {
      setCopiedContactId(null);
    }
  }

  async function handleCopySql() {
    try {
      await navigator.clipboard.writeText(MARKETPLACE_SETUP_SQL);
      setCopiedSql(true);
      window.setTimeout(() => setCopiedSql(false), 2000);
    } catch {
      setCopiedSql(false);
    }
  }

  if (setupReason !== null) {
    if (!isOwner) {
      return (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
          className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
        >
          <div className="max-w-md w-full glass-modal rounded-3xl p-6 sm:p-8 space-y-4 text-center">
            <h2 className="font-serif text-xl font-semibold text-[#1C1014] dark:text-white">
              Marketplace Unavailable
            </h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-200 leading-relaxed">
              The Marketplace is currently being prepared by the administrator. Please check back soon.
            </p>
            <button
              type="button"
              onClick={onRetrySetup}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl transition-all cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              <span>Refresh</span>
            </button>
          </div>
        </motion.div>
      );
    }

    return (
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: EASE_OUT_EXPO }}
        className="flex-1 overflow-y-auto px-4 sm:px-6 py-8 flex items-center justify-center"
      >
        <div className="max-w-xl w-full glass-modal rounded-3xl p-5 sm:p-8 space-y-5">
          <div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1014] dark:text-white mb-1.5">
              {setupReason === 'permission_denied'
                ? 'Grant Marketplace permissions in Supabase'
                : 'Enable ONEWALL Marketplace in Supabase'}
            </h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-200 leading-relaxed">
              Run this SQL once in your Supabase SQL Editor to create{' '}
              <code className="font-mono text-xs bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                public.marketplace_items
              </code>{' '}
              and{' '}
              <code className="font-mono text-xs bg-[#F3E8EB] dark:bg-zinc-800 dark:text-rose-200 px-1.5 py-0.5 rounded">
                public.user_verifications
              </code>
              :
            </p>
          </div>

          <div className="relative">
            <pre className="p-4 bg-[#240912] text-rose-50 text-xs font-mono rounded-xl overflow-x-auto leading-relaxed max-h-64 sm:max-h-72">
              {MARKETPLACE_SETUP_SQL}
            </pre>
            <button
              type="button"
              onClick={handleCopySql}
              className="absolute top-3 right-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-rose-100 bg-[#4C0519] hover:bg-[#6D102A] rounded-lg transition-colors cursor-pointer"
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

          <button
            type="button"
            onClick={onRetrySetup}
            className="inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-lg transition-all cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>I ran the SQL — Retry</span>
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-y-auto lg:overflow-hidden bg-transparent">
      {/* Left Sidebar */}
      <aside className="w-full lg:w-80 xl:w-[340px] lg:shrink-0 glass-bar lg:bg-white/55 dark:lg:bg-zinc-950/45 border-b lg:border-b-0 lg:border-r border-black/[0.06] dark:border-white/[0.08] p-3.5 sm:p-5 space-y-3 sm:space-y-4 lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#1C1014] dark:text-white">Marketplace</h1>
          <div className="flex items-center gap-1.5">
            {!isVerified && !isOwner && (
              <button
                type="button"
                onClick={onOpenVerifyModal}
                className="px-3 py-1.5 min-h-[40px] text-xs font-semibold text-sky-700 dark:text-sky-200 bg-sky-50/80 dark:bg-sky-950/60 hover:bg-sky-100/80 dark:hover:bg-sky-900/60 border border-sky-200/80 dark:border-sky-800/80 backdrop-blur-md rounded-full transition-colors whitespace-nowrap cursor-pointer"
              >
                Verify
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              aria-label="Refresh marketplace"
              className="w-11 h-11 lg:w-10 lg:h-10 rounded-full glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 text-[#4C0519] dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer disabled:opacity-60 shrink-0"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin text-[#881337] dark:text-rose-300' : ''}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        {/* Primary "+ Create new listing" CTA */}
        <motion.button
          type="button"
          whileTap={{ scale: 0.98 }}
          onClick={() => setIsComposerOpen((prev) => !prev)}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] text-sm font-semibold text-[#881337] dark:text-rose-200 bg-[#881337]/12 dark:bg-rose-950/60 hover:bg-[#881337]/18 dark:hover:bg-rose-900/60 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
        >
          {isComposerOpen ? (
            <>
              <X className="w-4 h-4" aria-hidden="true" />
              <span>Close listing form</span>
            </>
          ) : (
            <>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create new listing</span>
            </>
          )}
        </motion.button>

        {/* Status Navigation Menu */}
        <div
          className="flex lg:flex-col items-center lg:items-stretch gap-1 overflow-x-auto scrollbar-none pt-1.5 border-t border-black/[0.06] dark:border-white/[0.08]"
          role="tablist"
          aria-label="Filter marketplace status"
        >
          {(
            [
              { id: 'all', label: 'Browse All', shortLabel: 'All', count: items.length },
              { id: 'available', label: 'Available', shortLabel: 'Open', count: availableCount },
              { id: 'sold', label: 'Sold', shortLabel: 'Sold', count: soldCount },
              { id: 'saved', label: 'Saved Items', shortLabel: 'Saved', count: savedIds.length },
              { id: 'mine', label: 'Your Listings', shortLabel: 'Mine', count: null },
            ] as const
          ).map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onFilterChange(tab.id)}
                className={`px-3 py-2 min-h-[40px] rounded-xl flex items-center justify-center lg:justify-between gap-2 text-xs lg:text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-white/80 dark:bg-zinc-800/80 text-[#881337] dark:text-rose-300 shadow-xs'
                    : 'text-[#2D141B] dark:text-zinc-100 hover:bg-white/55 dark:hover:bg-white/[0.06]'
                }`}
              >
                <span className="lg:hidden">{tab.shortLabel}</span>
                <span className="hidden lg:inline">{tab.label}</span>
                {tab.count !== null && (
                  <span className="hidden lg:inline text-xs font-mono font-bold text-[#6B5058] dark:text-zinc-200 tabular-nums">
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Categories List */}
        <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] space-y-2">
          <p className="hidden lg:block px-1 text-xs font-bold uppercase tracking-wide text-[#6B5058] dark:text-zinc-200">
            Categories
          </p>
          <div className="flex lg:flex-col items-center lg:items-stretch gap-1.5 lg:gap-1 overflow-x-auto scrollbar-none pb-0.5 lg:pb-0">
            {(['All', ...MARKETPLACE_CATEGORIES] as const).map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-2 min-h-[38px] text-xs lg:text-sm font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 text-left cursor-pointer ${
                    active
                      ? 'bg-[#4C0519] text-white shadow-xs'
                      : 'glass-subtle lg:bg-transparent lg:border-transparent lg:shadow-none text-[#5C434B] dark:text-zinc-100 hover:bg-white/55 dark:hover:bg-white/[0.06] hover:text-[#1C1014] dark:hover:text-white'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Right Fullscreen Marketplace Product Grid */}
      <div className="lg:flex-1 min-w-0 lg:min-h-0 lg:overflow-y-auto p-3 sm:p-6 space-y-4 sm:space-y-5">
        {errorBanner && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-4 py-3 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-xl text-sm text-red-700 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Collapsible Create Listing Form */}
        <AnimatePresence>
          {isComposerOpen && (
            <motion.form
              key="market-composer"
              onSubmit={handleSubmit}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
              className="glass-surface rounded-2xl p-4 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Store className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[#1C1014] dark:text-white">Create a listing</h2>
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#6B5058] dark:text-zinc-200">
                  <span>Selling as</span>
                  <span className="font-semibold text-[#1C1014] dark:text-white">{displayName}</span>
                  <UserBadges
                    isOwner={isOwner}
                    isDeveloper={isDeveloper}
                    isVerified={isVerified}
                    compact
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Item or service title
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value.slice(0, MARKETPLACE_TITLE_MAX))}
                    placeholder="e.g. Calculus Textbook 8th Ed., Mechanical Keyboard, Math Tutoring"
                    disabled={isSubmitting}
                    className="w-full px-3.5 py-2.5 min-h-[42px] text-sm glass-input rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#A38A92] dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Price (blank = Free)
                  </label>
                  <div className="flex items-center">
                    <select
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'PHP')}
                      disabled={isSubmitting}
                      aria-label="Currency"
                      className="px-2.5 py-2.5 min-h-[42px] text-sm font-mono glass-subtle border-r-0 rounded-l-xl text-[#4C0519] dark:text-white font-semibold focus:outline-none cursor-pointer"
                    >
                      <option value="PHP">₱</option>
                      <option value="USD">$</option>
                    </select>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={priceInput}
                      onChange={(e) => setPriceInput(e.target.value)}
                      placeholder="0"
                      disabled={isSubmitting}
                      className="w-full px-3 py-2.5 min-h-[42px] text-sm font-mono tabular-nums glass-input rounded-r-xl text-[#1C1014] dark:text-white placeholder:text-[#A38A92] dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Category
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as MarketplaceCategory)}
                    disabled={isSubmitting}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm glass-input rounded-xl text-[#1C1014] dark:text-white focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none cursor-pointer"
                  >
                    {MARKETPLACE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Condition
                  </label>
                  <select
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as MarketplaceCondition)}
                    disabled={isSubmitting}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm glass-input rounded-xl text-[#1C1014] dark:text-white focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none cursor-pointer"
                  >
                    {MARKETPLACE_CONDITIONS.map((cond) => (
                      <option key={cond} value={cond}>
                        {cond}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Meetup / pickup spot
                  </label>
                  <input
                    type="text"
                    value={pickupLocation}
                    onChange={(e) =>
                      setPickupLocation(e.target.value.slice(0, MARKETPLACE_LOCATION_MAX))
                    }
                    placeholder="e.g. Main Gate, Library Lobby"
                    disabled={isSubmitting}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm glass-input rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#A38A92] dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-[#5C434B] dark:text-zinc-200 mb-1">
                    Contact details
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) =>
                      setContactInfo(e.target.value.slice(0, MARKETPLACE_CONTACT_MAX))
                    }
                    placeholder="FB Messenger, Phone, or Handle"
                    disabled={isSubmitting}
                    className="w-full px-3 py-2.5 min-h-[42px] text-sm glass-input rounded-xl text-[#1C1014] dark:text-white placeholder:text-[#A38A92] dark:placeholder:text-zinc-300 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={2}
                  placeholder="Describe condition, specs, payment options (GCash / Cash on Meetup), or bundle deals..."
                  disabled={isSubmitting}
                  className="w-full resize-none text-sm leading-relaxed text-[#1C1014] dark:text-white placeholder:text-[#A38A92] dark:placeholder:text-zinc-300 glass-input rounded-xl px-3.5 py-2.5 focus:border-[#881337] dark:focus:border-rose-400 focus:outline-none"
                />
              </div>

              {photos.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {photos.map((p) => (
                    <div
                      key={p.id}
                      className="relative aspect-square rounded-lg overflow-hidden border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04]"
                    >
                      <img
                        src={p.previewUrl}
                        alt="Uploaded photo preview"
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          URL.revokeObjectURL(p.previewUrl);
                          setPhotos((prev) => prev.filter((item) => item.id !== p.id));
                        }}
                        aria-label="Remove photo"
                        className="absolute top-1 right-1 w-6 h-6 rounded-full bg-zinc-950/75 text-white flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-3 h-3" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {formError && (
                <p
                  role="alert"
                  className="text-xs text-red-700 dark:text-red-200 bg-red-50 dark:bg-red-950/60 border border-red-200 dark:border-red-900 rounded-lg px-3 py-2"
                >
                  {formError}
                </p>
              )}

              <div className="pt-2 border-t border-[#F3E8EB] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleAddPhotos(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    disabled={isSubmitting || photos.length >= MAX_FEED_MEDIA_COUNT}
                    className="inline-flex items-center gap-1.5 px-3 py-2 min-h-[40px] text-xs font-medium text-[#4C0519] dark:text-zinc-100 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ImagePlus className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    <span>Add photos ({photos.length}/{MAX_FEED_MEDIA_COUNT})</span>
                  </button>
                </div>

                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => setIsComposerOpen(false)}
                    disabled={isSubmitting}
                    className="px-3.5 py-2 min-h-[40px] text-xs font-medium text-[#5C434B] dark:text-zinc-200 hover:text-[#1C1014] dark:hover:text-white rounded-lg cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !title.trim()}
                    className="inline-flex items-center gap-2 px-4 py-2 min-h-[40px] text-xs sm:text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-lg transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSubmitting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                        <span>Publishing...</span>
                      </>
                    ) : (
                      <>
                        <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Publish listing</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Today's Picks Header & Product Grid */}
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg sm:text-xl font-bold text-[#1C1014] dark:text-white">
            {selectedCategory === 'All' ? "Today's Picks" : selectedCategory}{' '}
            <span className="text-sm font-mono font-semibold text-[#6B5058] dark:text-zinc-200 tabular-nums">
              ({filteredItems.length})
            </span>
          </h2>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((idx) => (
              <div
                key={idx}
                className="glass-surface rounded-2xl overflow-hidden"
              >
                <div className="aspect-[4/3] bg-black/[0.04] dark:bg-white/[0.04]" />
                <div className="p-4 space-y-2">
                  <div className="h-3 w-24 bg-black/[0.06] dark:bg-white/[0.07] rounded" />
                  <div className="h-4 w-3/4 bg-black/[0.08] dark:bg-white/[0.09] rounded" />
                  <div className="h-4 w-16 bg-black/[0.06] dark:bg-white/[0.07] rounded" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
            className="glass-surface rounded-2xl px-6 py-14 text-center"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FFF1F2]/80 dark:bg-rose-950/60 border border-[#FECDD3]/80 dark:border-rose-900 flex items-center justify-center mx-auto mb-4">
              <ShoppingBag className="w-6 h-6 text-[#881337] dark:text-rose-300" aria-hidden="true" />
            </div>
            <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1014] dark:text-white mb-1.5">
              {items.length === 0 ? 'Marketplace is ready' : 'No matching listings'}
            </h2>
            <p className="text-sm sm:text-base text-[#5C434B] dark:text-zinc-200 max-w-md mx-auto mb-5">
              {items.length === 0
                ? 'Be the first to list textbooks, gadgets, merch, snacks, or student services.'
                : 'Try another category, filter, or search term.'}
            </p>
            {items.length === 0 && (
              <button
                type="button"
                onClick={() => setIsComposerOpen(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] text-sm font-semibold text-white bg-gradient-to-r from-[#580B1F] via-[#881337] to-[#9F1239] hover:brightness-110 rounded-xl cursor-pointer"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Sell an item</span>
              </button>
            )}
          </motion.div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5 pb-10">
            <AnimatePresence initial={false}>
              {filteredItems.map((item) => {
                const isOwn = item.user_id === user.id;
                const coverUrl = item.media[0]?.url;
                const isBroken = coverUrl ? brokenImages[`${item.id}-cover`] : true;
                const isSaved = savedSourceIds
                  ? savedSourceIds.has(`market:${item.id}`)
                  : savedSet.has(item.id);
                const liveVerify = verificationMap[item.user_id];
                const sellerIsOwner = item.seller_is_owner || Boolean(liveVerify?.is_owner);
                const sellerIsDeveloper =
                  Boolean(liveVerify?.is_developer) ||
                  Boolean(membersMap?.[item.user_id]?.is_developer) ||
                  developerUserIds.includes(item.user_id) ||
                  (isOwn && isDeveloper);
                const sellerIsVerified =
                  item.seller_is_verified || Boolean(liveVerify?.is_verified);

                return (
                  <motion.article
                    key={item.id}
                    layout="position"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.97 }}
                    transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                    className="group glass-surface hover:border-[#C7A6B0]/80 dark:hover:border-white/20 rounded-2xl overflow-hidden flex flex-col transition-all hover:-translate-y-0.5"
                  >
                    {/* Product Photo (65-75% visual focus, neutral backdrop) */}
                    <div className="relative aspect-[4/3] bg-black/[0.04] dark:bg-white/[0.04] overflow-hidden">
                      <button
                        type="button"
                        onClick={() => {
                          setDetailItemId(item.id);
                          setDetailImageIndex(0);
                          onSelectItem(item.id);
                        }}
                        className="w-full h-full block text-left cursor-pointer"
                        aria-label={`View ${item.title}`}
                      >
                        {coverUrl && !isBroken ? (
                          <img
                            src={coverUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [`${item.id}-cover`]: true,
                              }))
                            }
                            className={`w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02] ${
                              item.status === 'sold' ? 'opacity-65 grayscale-[30%]' : ''
                            }`}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#F7EFF2] to-[#ECDCE1] dark:from-zinc-800 dark:to-zinc-900 text-[#881337]/60 dark:text-rose-300/80">
                            <Store className="w-8 h-8" aria-hidden="true" />
                            <span className="text-xs font-mono text-[#6B5058] dark:text-zinc-200">
                              {item.category}
                            </span>
                          </div>
                        )}
                      </button>

                      {/* Subtle top/bottom protective scrim for overlaid controls */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/20 via-transparent to-black/25"
                      />

                      {/* Save toggle */}
                      <button
                        type="button"
                        onClick={() => toggleSaved(item.id)}
                        aria-label={isSaved ? 'Remove from saved items' : 'Save item'}
                        className="absolute top-2.5 right-2.5 w-10 h-10 rounded-full glass-icon-overlay flex items-center justify-center cursor-pointer"
                      >
                        <Bookmark
                          className={`w-4 h-4 ${
                            isSaved ? 'fill-rose-400 text-rose-400' : 'text-white'
                          }`}
                          aria-hidden="true"
                        />
                      </button>

                      {item.status !== 'available' && (
                        <div className="pointer-events-none absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-zinc-950/78 backdrop-blur-md border border-white/20 text-white text-xs font-mono font-semibold uppercase shadow-sm">
                          {item.status === 'sold' ? 'Sold' : 'Reserved'}
                        </div>
                      )}
                    </div>

                    {/* Product Info */}
                    <button
                      type="button"
                      onClick={() => {
                        setDetailItemId(item.id);
                        setDetailImageIndex(0);
                        onSelectItem(item.id);
                      }}
                      className="flex-1 p-4 text-left flex flex-col justify-between gap-2.5 cursor-pointer"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[13px] font-mono text-[#6B5058] dark:text-zinc-200">
                          <span className="truncate uppercase tracking-wide">
                            {item.category} · {item.condition}
                          </span>
                          <span className="shrink-0">{formatDate(item.created_at)}</span>
                        </div>
                        <h3 className="mt-1.5 text-[16px] font-semibold text-[#1C1014] dark:text-white line-clamp-2 leading-snug">
                          {item.title}
                        </h3>
                      </div>

                      <div className="pt-2.5 border-t border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-2">
                        <span className="text-lg font-mono font-bold tabular-nums text-[#4C0519] dark:text-rose-300">
                          {formatPrice(item.price, item.currency)}
                        </span>

                        <div className="flex items-center gap-1 min-w-0">
                          <span className="text-[14px] text-[#5C434B] dark:text-zinc-200 truncate">
                            {isOwn
                              ? 'You'
                              : membersMap?.[item.user_id]?.display_name?.trim() ||
                                item.seller_name ||
                                'Seller'}
                          </span>
                          <UserBadges
                            isOwner={sellerIsOwner}
                            isDeveloper={sellerIsDeveloper}
                            isVerified={sellerIsVerified}
                            compact
                          />
                        </div>
                      </div>
                    </button>
                  </motion.article>
                );
              })}
            </AnimatePresence>
          </div>
        )}

        <AdSenseUnit
          adClient="ca-pub-3254626386978617"
          adSlot="9739135393"
        />
      </div>

      {/* Product Detail Modal */}
      <AnimatePresence>
        {detailItem && (
          <motion.div
            key="market-detail-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={() => {
              setDetailItemId(null);
              onSelectItem(null);
            }}
            className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-3 sm:p-6"
            role="dialog"
            aria-modal="true"
            aria-label={detailItem.title}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto glass-modal rounded-3xl"
            >
              <div className="sticky top-0 z-10 px-5 py-3.5 glass-bar border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 min-w-0 text-xs font-mono text-[#6B5058] dark:text-zinc-200">
                  <span>{detailItem.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{detailItem.condition}</span>
                  <span aria-hidden="true">·</span>
                  <span
                    className={`font-semibold uppercase ${
                      detailItem.status === 'available'
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : detailItem.status === 'reserved'
                          ? 'text-amber-700 dark:text-amber-300'
                          : 'text-[#881337] dark:text-rose-300'
                    }`}
                  >
                    {detailItem.status}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setDetailItemId(null);
                    onSelectItem(null);
                  }}
                  aria-label="Close listing details"
                  className="w-9 h-9 rounded-lg hover:bg-black/5 dark:hover:bg-white/10 text-[#5C434B] dark:text-zinc-200 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>

              <div className="p-5 sm:p-6 space-y-5">
                {detailItem.media.length > 0 && (
                  <div className="space-y-2.5">
                    <div className="aspect-[16/10] rounded-xl overflow-hidden border border-black/10 dark:border-white/10 bg-black/[0.04] dark:bg-white/[0.04]">
                      <img
                        src={detailItem.media[detailImageIndex]?.url || detailItem.media[0].url}
                        alt={detailItem.title}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-contain bg-zinc-950/5"
                      />
                    </div>
                    {detailItem.media.length > 1 && (
                      <div className="flex items-center gap-2 overflow-x-auto pb-1">
                        {detailItem.media.map((m, idx) => (
                          <button
                            key={m.url}
                            type="button"
                            onClick={() => setDetailImageIndex(idx)}
                            className={`w-16 h-12 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                              idx === detailImageIndex
                                ? 'border-[#881337] dark:border-rose-400 ring-2 ring-[#881337]/20 dark:ring-rose-500/30'
                                : 'border-black/10 dark:border-white/10 opacity-75 hover:opacity-100'
                            }`}
                          >
                            <img
                              src={m.url}
                              alt={`${detailItem.title} ${idx + 1}`}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1014] dark:text-white">
                      {detailItem.title}
                    </h2>
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[13px] text-[#6B5058] dark:text-zinc-200">
                      <span>Listed by</span>
                      <span className="font-semibold text-[#1C1014] dark:text-white">
                        {detailItem.user_id === user.id
                          ? displayName
                          : membersMap?.[detailItem.user_id]?.display_name?.trim() ||
                            detailItem.seller_name ||
                            'Seller'}
                      </span>
                      <UserBadges
                        isOwner={
                          detailItem.seller_is_owner ||
                          Boolean(verificationMap[detailItem.user_id]?.is_owner)
                        }
                        isDeveloper={
                          Boolean(verificationMap[detailItem.user_id]?.is_developer) ||
                          Boolean(membersMap?.[detailItem.user_id]?.is_developer) ||
                          developerUserIds.includes(detailItem.user_id) ||
                          (detailItem.user_id === user.id && isDeveloper)
                        }
                        isVerified={
                          detailItem.seller_is_verified ||
                          Boolean(verificationMap[detailItem.user_id]?.is_verified)
                        }
                        compact
                      />
                      <span aria-hidden="true">·</span>
                      <span>{formatDate(detailItem.created_at)}</span>
                    </div>
                  </div>

                  <div className="text-2xl font-mono font-bold tabular-nums text-[#4C0519] dark:text-rose-300">
                    {formatPrice(detailItem.price, detailItem.currency)}
                  </div>
                </div>

                {detailItem.description && (
                  <ExpandableText
                    text={detailItem.description}
                    maxChars={300}
                    maxLines={6}
                    className="text-[15px] leading-[1.45] text-[#2D141B] dark:text-zinc-100"
                  />
                )}

                <div className="p-4 rounded-xl glass-subtle space-y-2 text-[14px]">
                  {detailItem.pickup_location && (
                    <div className="flex items-center gap-2 text-[#2D141B] dark:text-zinc-100">
                      <MapPin className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                      <span>Meetup: {detailItem.pickup_location}</span>
                    </div>
                  )}
                  {detailItem.contact_info && !isOwnerEmail(detailItem.contact_info) ? (
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-[#2D141B] dark:text-zinc-100 min-w-0">
                        <Phone className="w-4 h-4 text-[#881337] dark:text-rose-300 shrink-0" aria-hidden="true" />
                        <span className="truncate">{detailItem.contact_info}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopyContact(detailItem.id, detailItem.contact_info)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-[#4C0519] dark:text-white glass-subtle rounded-lg cursor-pointer shrink-0"
                      >
                        {copiedContactId === detailItem.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" aria-hidden="true" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[#6B5058] dark:text-zinc-200">
                      Message seller via ONEWALL Feed or meetup location above.
                    </p>
                  )}
                </div>

                {/* Actions */}
                <div className="pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2.5">
                  <button
                    type="button"
                    onClick={() => toggleSaved(detailItem.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] text-[13px] font-medium text-[#4C0519] dark:text-white glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800/80 rounded-xl cursor-pointer"
                  >
                    <Bookmark
                      className={`w-3.5 h-3.5 ${
                        savedSet.has(detailItem.id) ? 'fill-[#881337] text-[#881337] dark:fill-rose-400 dark:text-rose-400' : ''
                      }`}
                      aria-hidden="true"
                    />
                    <span>{savedSet.has(detailItem.id) ? 'Saved' : 'Save item'}</span>
                  </button>

                  {(detailItem.user_id === user.id || isOwner) && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['available', 'reserved', 'sold'] as const).map((statusOption) => (
                        <button
                          key={statusOption}
                          type="button"
                          onClick={() => handleStatusChange(detailItem, statusOption)}
                          className={`px-3 py-1.5 min-h-[38px] text-xs font-medium rounded-xl capitalize cursor-pointer ${
                            detailItem.status === statusOption
                              ? 'bg-[#4C0519] border border-[#4C0519] text-white'
                              : 'glass-subtle text-[#5C434B] dark:text-zinc-100 hover:text-[#1C1014] dark:hover:text-white'
                          }`}
                        >
                          {statusOption}
                        </button>
                      ))}

                      {confirmDeleteId === detailItem.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleDelete(detailItem)}
                            disabled={deletingId === detailItem.id}
                            className="px-3 py-1.5 min-h-[38px] text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                          >
                            {deletingId === detailItem.id ? 'Deleting...' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2.5 py-1.5 min-h-[38px] text-xs font-medium text-[#5C434B] dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-800 rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(detailItem.id)}
                          aria-label="Delete listing"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center text-[#8E737B] dark:text-zinc-300 hover:text-red-700 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 rounded-lg cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
