import {
  Bell,
  CalendarClock,
  CheckCheck,
  Crown,
  FlaskConical,
  Heart,
  HelpCircle,
  Megaphone,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Trash2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useState } from 'react';
import type { SocialSetupReason } from '../services/socialService';
import type { NotificationRecord } from '../types/social';
import { SocialSetupCard } from './SocialSetupCard';
import { useToast } from './ToastProvider';

interface NotificationsPopoverProps {
  isOpen: boolean;
  notifications: NotificationRecord[];
  setupReason: SocialSetupReason | null;
  isOwner?: boolean;
  soundMuted?: boolean;
  onToggleSound?: () => void;
  onClose: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
  onDelete: (id: string) => void;
  onSelectNotification: (item: NotificationRecord) => void;
  onRetrySetup: () => void;
}

function formatTimeAgo(iso: string): string {
  if (!iso) return 'Now';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (diffSec < 60) return 'Just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  return `${Math.floor(diffSec / 86400)}d ago`;
}

function NotificationTypeIcon({ type }: { type: NotificationRecord['type'] }) {
  if (type === 'owner_post') return <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
  if (type === 'announcement') return <Megaphone className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />;
  if (type === 'call') return <PhoneCall className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
  if (type === 'dm') return <MessageSquare className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />;
  if (type === 'reaction') return <Heart className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />;
  if (type === 'comment') return <MessageCircle className="w-3.5 h-3.5 text-[#580B1F] dark:text-rose-300" aria-hidden="true" />;
  if (type === 'event_reminder') return <CalendarClock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
  if (type === 'wall_post') return <MessageSquare className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />;
  if (type === 'ama_question') return <HelpCircle className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" aria-hidden="true" />;
  if (type === 'group_activity') return <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
  if (type === 'research_activity') return <FlaskConical className="w-3.5 h-3.5 text-[#881337] dark:text-rose-400" aria-hidden="true" />;
  return <UserPlus className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
}

export function NotificationsPopover({
  isOpen,
  notifications,
  setupReason,
  isOwner = false,
  soundMuted = false,
  onToggleSound,
  onClose,
  onMarkRead,
  onMarkAllRead,
  onDelete,
  onSelectNotification,
  onRetrySetup,
}: NotificationsPopoverProps) {
  const { showToast } = useToast();
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications],
  );

  const visibleItems = useMemo(() => {
    if (filter === 'unread') {
      return notifications.filter((n) => !n.is_read);
    }
    return notifications;
  }, [notifications, filter]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/35 backdrop-blur-[1px] flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Notifications"
        >
          <motion.div
            initial={{ y: -12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md h-[100dvh] md:mt-16 md:mr-4 md:h-[min(640px,calc(100dvh-5rem))] pt-safe pb-safe md:pt-0 md:pb-0 glass-modal md:rounded-3xl flex flex-col overflow-hidden text-[#1C1014] dark:text-zinc-100"
          >
            {/* Header */}
            <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-black/[0.06] dark:border-white/[0.08] bg-white/50 dark:bg-zinc-950/45 backdrop-blur-xl flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <Bell className="w-4 h-4 text-[#881337] dark:text-rose-400 shrink-0" aria-hidden="true" />
                <h2 className="font-serif text-lg font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                  Notifications
                </h2>
                {unreadCount > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-mono font-semibold text-white bg-[#881337] rounded-full tabular-nums shrink-0">
                    {unreadCount}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {onToggleSound && (
                  <button
                    type="button"
                    onClick={onToggleSound}
                    title={soundMuted ? 'Unmute notification sound' : 'Mute notification sound'}
                    aria-label={soundMuted ? 'Unmute notification sound' : 'Mute notification sound'}
                    className={`p-2 min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] flex items-center justify-center rounded-xl transition-colors cursor-pointer ${
                      soundMuted
                        ? 'text-[#8E737B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                        : 'text-[#881337] dark:text-rose-300 glass-subtle hover:bg-white/80 dark:hover:bg-zinc-800'
                    }`}
                  >
                    {soundMuted ? (
                      <VolumeX className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <Volume2 className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>
                )}
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      onMarkAllRead();
                      showToast({
                        type: 'success',
                        title: 'Notifications cleared',
                        message: 'Marked all notifications as read.',
                      });
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 min-h-[44px] md:min-h-[36px] text-xs font-medium text-[#4C0519] dark:text-rose-300 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span className="hidden min-[360px]:inline">Mark all read</span>
                    <span className="min-[360px]:hidden">Read all</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close notifications"
                  className="p-2 min-h-[44px] min-w-[44px] md:min-h-[36px] md:min-w-[36px] flex items-center justify-center text-[#5C434B] dark:text-zinc-400 hover:text-[#1C1014] dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.08] rounded-xl cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            {setupReason !== null ? (
              <SocialSetupCard
                reason={setupReason}
                featureName="Notifications"
                isOwner={isOwner}
                onRetry={onRetrySetup}
              />
            ) : (
              <>
                <div className="px-5 py-2.5 border-b border-black/[0.05] dark:border-white/[0.07] flex items-center gap-1.5 shrink-0">
                  {(['all', 'unread'] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setFilter(tab)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-xl transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                        filter === tab
                          ? 'bg-[#4C0519] dark:bg-[#881337] text-white shadow-xs'
                          : 'glass-subtle text-[#5C434B] dark:text-zinc-300 hover:text-[#1C1014] dark:hover:text-white'
                      }`}
                    >
                      {tab === 'all' ? `All (${notifications.length})` : `Unread (${unreadCount})`}
                    </button>
                  ))}
                </div>

                <div className="flex-1 overflow-y-auto divide-y divide-black/[0.05] dark:divide-white/[0.06]">
                  {visibleItems.length === 0 ? (
                    <div className="px-6 py-16 text-center">
                      <div className="w-12 h-12 rounded-2xl glass-subtle flex items-center justify-center mx-auto mb-3.5">
                        {filter === 'unread' ? (
                          <CheckCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        ) : (
                          <Bell className="w-5 h-5 text-[#881337] dark:text-rose-400" aria-hidden="true" />
                        )}
                      </div>
                      <p className="text-sm font-semibold text-[#1C1014] dark:text-zinc-100">
                        {filter === 'unread' ? 'You are all caught up' : 'No notifications yet'}
                      </p>
                      <p className="text-xs text-[#6B5058] dark:text-zinc-400 mt-1.5 max-w-xs mx-auto leading-relaxed">
                        {filter === 'unread' && notifications.length > 0
                          ? 'Every activity notification has been read. Switch back to All to review past updates.'
                          : 'Reactions, comments, mentions, and followers appear here in real time. Direct messages have their own alerts in Chats.'}
                      </p>
                      {filter === 'unread' && notifications.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilter('all')}
                          className="mt-4 px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold text-[#881337] dark:text-rose-300 cursor-pointer transition-colors"
                        >
                          Show all notifications
                        </button>
                      )}
                    </div>
                  ) : (
                    visibleItems.map((item) => (
                      <div
                        key={item.id}
                        className={`px-5 py-3.5 flex items-start gap-3 transition-colors ${
                          item.is_read
                            ? 'bg-transparent hover:bg-black/[0.02] dark:hover:bg-white/[0.03]'
                            : 'bg-rose-500/[0.07] dark:bg-rose-500/[0.12]'
                        }`}
                      >
                        <div className="w-9 h-9 rounded-full glass-subtle flex items-center justify-center shrink-0 mt-0.5">
                          <NotificationTypeIcon type={item.type} />
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            if (!item.is_read) onMarkRead(item.id);
                            onSelectNotification(item);
                            onClose();
                          }}
                          className="flex-1 min-w-0 text-left cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-[#1C1014] dark:text-zinc-100 truncate">
                              {item.title}
                            </p>
                            <span className="text-[11px] font-mono text-[#8E737B] dark:text-zinc-400 shrink-0 tabular-nums">
                              {formatTimeAgo(item.created_at)}
                            </span>
                          </div>
                          <p className="text-xs text-[#5C434B] dark:text-zinc-400 mt-0.5 line-clamp-2">
                            {item.body}
                          </p>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            onDelete(item.id);
                            showToast({
                              type: 'info',
                              title: 'Notification removed',
                            });
                          }}
                          aria-label="Delete notification"
                          className="p-1.5 text-[#8E737B] dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 rounded-lg cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
