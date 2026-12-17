import type { User } from '@supabase/supabase-js';
import {
  BellRing,
  Calendar,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Globe,
  ImagePlus,
  ListFilter,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Share2,
  Star,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  createCampusEvent,
  deleteCampusEvent,
  fetchCampusEventsBundle,
  setEventRsvp,
  triggerSingleEventReminderNotification,
} from '../services/communityPlusService';
import { uploadFeedMediaFiles, validateFeedFile } from '../services/feedService';
import {
  type CampusEventRecord,
  EVENT_CATEGORIES,
  type EventRsvpRecord,
  type EventRsvpStatus,
} from '../types/communityPlus';
import { ExpandableText } from './ExpandableText';
import type { ResolvedMemberProfile } from './ProfileView';
import { useToast } from './ToastProvider';

interface EventsViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  isOwner: boolean;
  membersMap?: Record<string, ResolvedMemberProfile>;
  onOpenProfile: (userId: string) => void;
  onShareEventToFeed?: (event: CampusEventRecord) => Promise<void>;
}

const BANNER_TONES: Record<CampusEventRecord['banner_tone'], string> = {
  maroon: 'from-[#4C0519] via-[#881337] to-[#9F1239]',
  emerald: 'from-[#064E3B] via-[#047857] to-[#10B981]',
  indigo: 'from-[#1E1B4B] via-[#3730A3] to-[#4F46E5]',
  amber: 'from-[#451A03] via-[#92400E] to-[#D97706]',
};

function formatEventDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export function EventsView({
  user,
  displayName,
  avatarUrl,
  isOwner,
  membersMap,
  onOpenProfile,
  onShareEventToFeed,
}: EventsViewProps) {
  const { showToast } = useToast();
  const [events, setEvents] = useState<CampusEventRecord[]>([]);
  const [rsvps, setRsvps] = useState<EventRsvpRecord[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDayIso, setSelectedDayIso] = useState<string | null>(null);

  // Create Event modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>(EVENT_CATEGORIES[0]);
  const [startsAtLocal, setStartsAtLocal] = useState(() => {
    const dt = new Date(Date.now() + 2 * 60 * 60 * 1000);
    dt.setMinutes(0, 0, 0);
    const offset = dt.getTimezoneOffset() * 60000;
    return new Date(dt.getTime() - offset).toISOString().slice(0, 16);
  });
  const [location, setLocation] = useState('');
  const [isOnline, setIsOnline] = useState(false);
  const [bannerTone, setBannerTone] =
    useState<CampusEventRecord['banner_tone']>('maroon');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoName, setPhotoName] = useState('');
  const [isDraggingPhoto, setIsDraggingPhoto] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [busyRsvpEventId, setBusyRsvpEventId] = useState<string | null>(null);

  const loadEvents = useCallback(
    async (quiet = false) => {
      if (!quiet) setIsLoading(true);
      else setIsRefreshing(true);
      try {
        const bundle = await fetchCampusEventsBundle();
        setEvents(bundle.events);
        setRsvps(bundle.rsvps);
      } catch (err) {
        showToast({
          type: 'error',
          title: 'Could not load events',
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
    void loadEvents(false);
  }, [loadEvents]);

  const rsvpMap = useMemo(() => {
    const map = new Map<
      string,
      {
        goingCount: number;
        interestedCount: number;
        myStatus: EventRsvpStatus | null;
      }
    >();
    for (const r of rsvps) {
      const prev = map.get(r.event_id) ?? {
        goingCount: 0,
        interestedCount: 0,
        myStatus: null,
      };
      if (r.status === 'going') prev.goingCount += 1;
      if (r.status === 'interested') prev.interestedCount += 1;
      if (r.user_id === user.id) prev.myStatus = r.status;
      map.set(r.event_id, prev);
    }
    return map;
  }, [rsvps, user.id]);

  const filteredEvents = useMemo(() => {
    return events.filter((ev) => {
      if (categoryFilter === 'my-rsvps') {
        const info = rsvpMap.get(ev.id);
        if (!info?.myStatus) return false;
      } else if (categoryFilter !== 'all' && ev.category !== categoryFilter) {
        return false;
      }
      if (selectedDayIso && ev.starts_at.slice(0, 10) !== selectedDayIso) {
        return false;
      }
      return true;
    });
  }, [events, categoryFilter, rsvpMap, selectedDayIso]);

  const calendarDays = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstWeekday = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells: Array<{ dateIso: string; dayNum: number; events: CampusEventRecord[] } | null> =
      [];
    for (let i = 0; i < firstWeekday; i += 1) cells.push(null);
    for (let d = 1; d <= daysInMonth; d += 1) {
      const dateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      const dayEvents = events.filter((ev) => ev.starts_at.slice(0, 10) === dateIso);
      cells.push({ dateIso, dayNum: d, events: dayEvents });
    }
    return cells;
  }, [calendarMonth, events]);

  async function handleEventPhotoSelect(fileList: FileList | null) {
    const file = fileList?.[0];
    if (!file || isUploadingPhoto) return;

    if (!file.type.startsWith('image/')) {
      showToast({
        type: 'warning',
        title: 'Image required',
        message: 'Please drag & drop a JPG, PNG, GIF, or WebP photo for the event.',
      });
      return;
    }

    const validation = validateFeedFile(file);
    if ('error' in validation) {
      showToast({
        type: 'warning',
        title: 'Unsupported photo',
        message: validation.error,
      });
      return;
    }

    setIsUploadingPhoto(true);
    try {
      const uploaded = await uploadFeedMediaFiles(user.id, [file]);
      const first = uploaded[0];
      if (!first) throw new Error('No image URL returned after upload.');
      setPhotoUrl(first.url);
      setPhotoName(first.name);
      showToast({
        type: 'success',
        title: 'Event photo uploaded',
        message: first.name,
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Photo upload failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsUploadingPhoto(false);
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  }

  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !startsAtLocal || isCreating || isUploadingPhoto) return;
    setIsCreating(true);
    try {
      const isoStart = new Date(startsAtLocal).toISOString();
      const created = await createCampusEvent({
        creatorId: user.id,
        creatorName: displayName,
        creatorAvatar: avatarUrl ?? '',
        title,
        description,
        category,
        startsAt: isoStart,
        location: isOnline ? location.trim() || 'Online / ONEWALL Live' : location,
        isOnline,
        bannerTone,
        photoUrl: photoUrl.trim(),
      });
      setEvents((prev) =>
        [...prev, created].sort(
          (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime(),
        ),
      );
      setIsCreateOpen(false);
      setTitle('');
      setDescription('');
      setLocation('');
      setPhotoUrl('');
      setPhotoName('');
      setIsDraggingPhoto(false);
      showToast({
        type: 'success',
        title: 'Event published',
        message: 'Members can now RSVP to this event.',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'Could not create event',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setIsCreating(false);
    }
  }

  async function handleRsvp(ev: CampusEventRecord, nextStatus: EventRsvpStatus) {
    if (busyRsvpEventId === ev.id) return;
    setBusyRsvpEventId(ev.id);
    const current = rsvpMap.get(ev.id)?.myStatus ?? null;
    const resolvedStatus = current === nextStatus ? null : nextStatus;

    try {
      const saved = await setEventRsvp({
        eventId: ev.id,
        eventTitle: ev.title,
        eventStartsAt: ev.starts_at,
        userId: user.id,
        userName: displayName,
        userAvatar: avatarUrl ?? '',
        status: resolvedStatus,
      });
      setRsvps((prev) => {
        const withoutMine = prev.filter(
          (r) => !(r.event_id === ev.id && r.user_id === user.id),
        );
        return saved ? [saved, ...withoutMine] : withoutMine;
      });
      showToast({
        type: 'success',
        title: resolvedStatus
          ? `Marked as ${resolvedStatus === 'going' ? 'Going' : 'Interested'}`
          : 'RSVP removed',
      });
    } catch (err) {
      showToast({
        type: 'error',
        title: 'RSVP update failed',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setBusyRsvpEventId(null);
    }
  }

  async function handleSendReminder(ev: CampusEventRecord) {
    try {
      const created = await triggerSingleEventReminderNotification(
        user.id,
        displayName,
        avatarUrl ?? '',
        {
          id: ev.id,
          title: ev.title,
          startsAt: ev.starts_at,
        },
      );
      showToast({
        type: created ? 'success' : 'info',
        title: created ? 'Reminder added to Notifications' : 'Reminder already sent',
        message: created
          ? `You will see "${ev.title}" in your Notifications bell.`
          : 'A reminder for this event was already queued in your Notifications.',
      });
    } catch {
      showToast({ type: 'error', title: 'Could not create reminder' });
    }
  }

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 space-y-5 pb-12">
        {/* Header */}
        <div className="glass-surface rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-[0_1px_2px_rgba(28,16,20,0.05)]">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight">
              Events &amp; Campus Calendar
            </h1>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400">
              Host campus meetups, study jams, or tournaments with Going / Interested RSVPs and automatic Notification reminders.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadEvents(true)}
              disabled={isRefreshing}
              aria-label="Refresh events"
              className="min-h-[42px] min-w-[42px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 ${isRefreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-4 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Create Event</span>
            </button>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="glass-surface rounded-2xl p-3.5 sm:p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
            {[
              { id: 'all', label: `All Events (${events.length})` },
              { id: 'my-rsvps', label: 'My RSVPs' },
              ...EVENT_CATEGORIES.map((c) => ({ id: c, label: c })),
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setCategoryFilter(tab.id)}
                className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors tabular-nums ${
                  categoryFilter === tab.id
                    ? 'bg-[#881337] text-white shadow-sm'
                    : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setViewMode('list');
                setSelectedDayIso(null);
              }}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'list'
                  ? 'bg-[#4C0519] text-white shadow-sm'
                  : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
              }`}
            >
              <ListFilter className="w-3.5 h-3.5" aria-hidden="true" />
              <span>List</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                viewMode === 'calendar'
                  ? 'bg-[#4C0519] text-white shadow-sm'
                  : 'glass-subtle text-[#5C434B] dark:text-zinc-300'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Calendar</span>
            </button>
          </div>
        </div>

        {/* Monthly Calendar Grid */}
        {viewMode === 'calendar' && (
          <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-serif text-lg font-bold">
                {new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(
                  calendarMonth,
                )}
              </h2>
              <div className="flex items-center gap-1.5">
                {selectedDayIso && (
                  <button
                    type="button"
                    onClick={() => setSelectedDayIso(null)}
                    className="min-h-[34px] px-2.5 rounded-lg glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 cursor-pointer"
                  >
                    Clear day ({selectedDayIso})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1),
                    )
                  }
                  aria-label="Previous month"
                  className="min-h-[36px] min-w-[36px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth(
                      (prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1),
                    )
                  }
                  aria-label="Next month"
                  className="min-h-[36px] min-w-[36px] rounded-xl glass-subtle flex items-center justify-center cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center text-[10px] sm:text-[11px] font-mono uppercase text-[#6B5058] dark:text-zinc-400">
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d} className="py-1">
                  <span className="sm:hidden">{d.slice(0, 1)}</span>
                  <span className="hidden sm:inline">{d}</span>
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
              {calendarDays.map((cell, idx) => {
                if (!cell) {
                  return <div key={`empty-${idx}`} className="min-h-[48px] sm:min-h-[68px] rounded-xl" />;
                }
                const isSelected = selectedDayIso === cell.dateIso;
                const hasEvents = cell.events.length > 0;
                return (
                  <button
                    key={cell.dateIso}
                    type="button"
                    onClick={() =>
                      setSelectedDayIso((prev) => (prev === cell.dateIso ? null : cell.dateIso))
                    }
                    className={`min-h-[48px] sm:min-h-[68px] p-1 sm:p-2 rounded-lg sm:rounded-xl border text-left flex flex-col justify-between transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-[#881337] text-white border-[#881337] shadow-sm'
                        : hasEvents
                          ? 'bg-rose-50/70 dark:bg-rose-950/35 border-[#881337]/30 dark:border-rose-700/40 backdrop-blur-sm hover:border-[#881337]'
                          : 'glass-subtle'
                    }`}
                  >
                    <span className="text-[11px] sm:text-xs font-mono font-bold tabular-nums">{cell.dayNum}</span>
                    {hasEvents && (
                      <span
                        className={`text-[9px] sm:text-[10px] font-semibold truncate ${
                          isSelected ? 'text-white' : 'text-[#881337] dark:text-rose-300'
                        }`}
                      >
                        <span className="sm:hidden">{cell.events.length}•</span>
                        <span className="hidden sm:inline">
                          {cell.events.length} {cell.events.length === 1 ? 'event' : 'events'}
                        </span>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Events Cards List */}
        {isLoading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-60 rounded-2xl glass-surface opacity-70"
              />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="glass-surface rounded-2xl p-12 text-center space-y-3">
            <Calendar className="w-9 h-9 mx-auto text-[#881337]/70" aria-hidden="true" />
            <h2 className="font-serif text-xl font-semibold">No Upcoming Events</h2>
            <p className="text-sm text-[#5C434B] dark:text-zinc-400 max-w-md mx-auto">
              Create a study session, club meetup, or campus event so classmates can RSVP and receive reminders.
            </p>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold cursor-pointer"
            >
              Host an Event
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredEvents.map((ev) => {
              const info = rsvpMap.get(ev.id) ?? {
                goingCount: 0,
                interestedCount: 0,
                myStatus: null,
              };
              const busy = busyRsvpEventId === ev.id;
              return (
                <article
                  key={ev.id}
                  className="glass-surface rounded-2xl overflow-hidden h-full flex flex-col justify-between shadow-[0_1px_2px_rgba(28,16,20,0.05)]"
                >
                  <div>
                    <div
                      className={`px-5 py-4 bg-gradient-to-r ${BANNER_TONES[ev.banner_tone]} text-white flex items-start justify-between gap-3`}
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-mono uppercase tracking-wider text-white/85 truncate">
                          {ev.category}
                        </p>
                        <h2 className="font-serif text-lg sm:text-xl font-bold mt-0.5 leading-snug line-clamp-2">
                          {ev.title}
                        </h2>
                      </div>
                      {(ev.creator_id === user.id || isOwner) && (
                        <button
                          type="button"
                          onClick={() =>
                            void deleteCampusEvent(ev.id).then(() =>
                              setEvents((prev) => prev.filter((item) => item.id !== ev.id)),
                            )
                          }
                          aria-label="Delete event"
                          className="p-1.5 rounded-lg bg-black/20 hover:bg-black/40 text-white cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {ev.photo_url && (
                      <div className="relative h-44 sm:h-48 w-full overflow-hidden bg-black/10 dark:bg-white/5 border-b border-black/[0.06] dark:border-white/[0.08]">
                        <img
                          src={ev.photo_url}
                          alt={ev.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                    )}

                    <div className="p-5 space-y-3">
                      <div className="space-y-1.5 text-xs text-[#4C3940] dark:text-zinc-300">
                        <p className="flex items-center gap-2 font-mono font-semibold text-[#881337] dark:text-rose-300">
                          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          <span>{formatEventDate(ev.starts_at)}</span>
                        </p>
                        <p className="flex items-center gap-2">
                          {ev.is_online ? (
                            <Globe className="w-3.5 h-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
                          ) : (
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-[#881337]" aria-hidden="true" />
                          )}
                          <span>{ev.location || 'Campus / ONEWALL'}</span>
                        </p>
                      </div>

                      {ev.description && (
                        <ExpandableText
                          text={ev.description}
                          maxChars={135}
                          maxLines={3}
                          scrollMaxHeightClass="max-h-36"
                          className="text-sm text-[#1C1014] dark:text-zinc-200 leading-relaxed"
                        />
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#6B5058] dark:text-zinc-400">
                        <button
                          type="button"
                          onClick={() => onOpenProfile(ev.creator_id)}
                          className="hover:underline cursor-pointer"
                        >
                          Hosted by{' '}
                          <strong className="text-[#1C1014] dark:text-zinc-200">
                            {ev.creator_id === user.id
                              ? displayName
                              : membersMap?.[ev.creator_id]?.display_name?.trim() ||
                                ev.creator_name ||
                                'Member'}
                          </strong>
                        </button>
                        <span className="font-mono tabular-nums inline-flex items-center gap-1">
                          <Users className="w-3.5 h-3.5" aria-hidden="true" />
                          {info.goingCount} going · {info.interestedCount} interested
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="px-5 pb-4 pt-2 border-t border-black/[0.06] dark:border-white/[0.08] flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRsvp(ev, 'going')}
                      className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        info.myStatus === 'going'
                          ? 'bg-[#881337] text-white shadow-sm'
                          : 'glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/70 text-[#1C1014] dark:text-zinc-200'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Going</span>
                    </button>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleRsvp(ev, 'interested')}
                      className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                        info.myStatus === 'interested'
                          ? 'bg-amber-600 text-white shadow-sm'
                          : 'glass-subtle hover:bg-white/75 dark:hover:bg-zinc-800/70 text-[#1C1014] dark:text-zinc-200'
                      }`}
                    >
                      <Star className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Interested</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleSendReminder(ev)}
                      title="Send notification reminder"
                      aria-label="Send notification reminder"
                      className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl glass-subtle hover:border-[#881337] flex items-center justify-center cursor-pointer"
                    >
                      <BellRing className="w-4 h-4 text-[#881337] dark:text-rose-300" aria-hidden="true" />
                    </button>

                    {onShareEventToFeed && (
                      <button
                        type="button"
                        onClick={() => void onShareEventToFeed(ev)}
                        title="Share event to Feed"
                        aria-label="Share event to Feed"
                        className="min-h-[40px] min-w-[40px] px-2.5 rounded-xl glass-subtle hover:border-[#881337] flex items-center justify-center cursor-pointer"
                      >
                        <Share2 className="w-4 h-4 text-[#5C434B] dark:text-zinc-300" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Event Modal */}
      {isCreateOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Create Campus Event"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateEvent}
            className="w-full max-w-lg max-h-[92dvh] overflow-y-auto glass-modal rounded-3xl p-4 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-xl font-bold">Create Campus Event</h2>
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
                <label className="block text-xs font-semibold mb-1">Event Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Finals Night Study Session"
                  className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  >
                    {EVENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">Date &amp; Time *</label>
                  <input
                    type="datetime-local"
                    required
                    value={startsAtLocal}
                    onChange={(e) => setStartsAtLocal(e.target.value)}
                    className="w-full min-h-[42px] px-3 rounded-xl glass-input text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    {isOnline ? 'Meeting Link / Channel' : 'Campus Location'}
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder={isOnline ? 'ONEWALL Live or Discord' : 'Main Library Room 204'}
                    className="w-full min-h-[42px] px-3.5 rounded-xl glass-input text-sm"
                  />
                </div>
                <label className="min-h-[42px] px-3.5 rounded-xl glass-subtle flex items-center gap-2 text-xs font-semibold cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isOnline}
                    onChange={(e) => setIsOnline(e.target.checked)}
                    className="accent-[#881337]"
                  />
                  <span>Online / Virtual Event</span>
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Details</label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  rows={3}
                  placeholder="Agenda, materials to bring, or organizer notes..."
                  className="w-full px-3.5 py-2.5 rounded-xl glass-input text-sm focus:outline-none focus:border-[#881337]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">
                  Event Poster / Photo (Optional)
                </label>
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPhoto(true);
                  }}
                  onDragLeave={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPhoto(false);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setIsDraggingPhoto(false);
                    void handleEventPhotoSelect(e.dataTransfer.files);
                  }}
                  onClick={() => photoInputRef.current?.click()}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      photoInputRef.current?.click();
                    }
                  }}
                  className={`rounded-2xl border-2 border-dashed p-3.5 transition-colors cursor-pointer ${
                    isDraggingPhoto
                      ? 'border-[#881337] bg-[#881337]/10 dark:bg-rose-500/15'
                      : 'border-black/15 dark:border-white/20 glass-subtle hover:border-[#881337]/60'
                  }`}
                >
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => void handleEventPhotoSelect(e.target.files)}
                  />

                  {photoUrl ? (
                    <div className="flex items-center gap-3">
                      <img
                        src={photoUrl}
                        alt={photoName || 'Event preview'}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 rounded-xl object-cover shrink-0 border border-black/10 dark:border-white/15"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-semibold truncate">
                          {photoName || 'Event cover photo attached'}
                        </p>
                        <p className="text-[11px] text-[#5C434B] dark:text-zinc-400">
                          Drop a new photo or click to replace
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPhotoUrl('');
                          setPhotoName('');
                        }}
                        aria-label="Remove event photo"
                        className="min-h-[34px] min-w-[34px] rounded-lg glass-subtle hover:bg-red-500/15 text-red-600 dark:text-rose-300 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3 text-left">
                      <div className="w-10 h-10 rounded-xl bg-[#881337]/10 dark:bg-rose-500/15 text-[#881337] dark:text-rose-300 flex items-center justify-center shrink-0">
                        {isUploadingPhoto ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : isDraggingPhoto ? (
                          <Upload className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <ImagePlus className="w-4 h-4" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-semibold">
                          {isUploadingPhoto
                            ? 'Uploading event photo...'
                            : 'Drag & drop an event photo here, or click to browse'}
                        </p>
                        <p className="text-[11px] text-[#5C434B] dark:text-zinc-400">
                          JPG, PNG, GIF or WebP up to 15 MB
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Theme Banner</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {(['maroon', 'emerald', 'indigo', 'amber'] as const).map((tone) => (
                    <button
                      key={tone}
                      type="button"
                      onClick={() => setBannerTone(tone)}
                      className={`min-h-[38px] rounded-xl bg-gradient-to-r ${BANNER_TONES[tone]} text-white text-xs font-semibold capitalize cursor-pointer ${
                        bannerTone === tone ? 'ring-2 ring-offset-2 ring-[#881337]' : 'opacity-80'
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
                disabled={!title.trim() || isCreating || isUploadingPhoto}
                className="min-h-[42px] px-5 rounded-xl bg-[#881337] hover:bg-[#6D102A] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Publish Event</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
