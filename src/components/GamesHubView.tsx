import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Footprints,
  Gamepad2,
  Grid2x2,
  Layers,
  LayoutGrid,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import type { ComponentType } from 'react';
import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { sanitizeWebsiteAvatarUrl } from '../lib/identity';
import { emitBadgeMetricsUpdated } from '../services/communityPlusService';
import { DEFAULT_GAME_FLAGS, type GameFlags } from '../services/moderationService';

const Game2048 = lazy(() =>
  import('./games/Game2048').then((m) => ({ default: m.Game2048 })),
);
const MemoryMatchGame = lazy(() =>
  import('./games/MemoryMatchGame').then((m) => ({ default: m.MemoryMatchGame })),
);
const SnakeGame = lazy(() =>
  import('./games/SnakeGame').then((m) => ({ default: m.SnakeGame })),
);
const StickmanRunnerGame = lazy(() =>
  import('./games/StickmanRunnerGame').then((m) => ({ default: m.StickmanRunnerGame })),
);
const TetrisGame = lazy(() =>
  import('./games/TetrisGame').then((m) => ({ default: m.TetrisGame })),
);

const BANNER_TETRIS = '/src/assets/images/game_banner_tetris_arena_1796045816426.jpg';
const BANNER_STICKMAN = '/src/assets/images/game_banner_stickman_run_1796045817340.jpg';
const BANNER_2048 = '/src/assets/images/game_banner_2048_tiles_1796045816532.jpg';
const BANNER_SNAKE = '/src/assets/images/game_banner_retro_snake_1796045817799.jpg';
const BANNER_MEMORY = '/src/assets/images/game_banner_memory_flip_1796045818431.jpg';

export type ActiveMiniGame = 'hub' | 'tetris' | 'stickman' | '2048' | 'snake' | 'memory';
type PlayableGameId = Exclude<ActiveMiniGame, 'hub'>;
type DashboardSection = 'home' | 'your-games' | 'multiplayer' | 'leaderboards';
type GameCategory = 'all' | 'arcade' | 'runner' | 'puzzle' | 'multiplayer';
type LeaderboardKey =
  | 'tetris_solo'
  | 'tetris_multi'
  | 'stickman_run'
  | 'puzzle_2048'
  | 'retro_snake'
  | 'memory_flip';

interface LeaderboardEntry {
  userId: string;
  name: string;
  avatarUrl: string;
  score: number;
  wins: number;
  meta: string;
}

interface PublicRoomSummary {
  code: string;
  name: string;
  status: 'waiting' | 'countdown' | 'playing' | 'finished';
  playerCount: number;
  maxPlayers: number;
  hostName: string;
}

interface GameCatalogItem {
  id: PlayableGameId;
  title: string;
  subtitle: string;
  categoryLabel: string;
  modeLabel: string;
  categories: Exclude<GameCategory, 'all'>[];
  description: string;
  bannerSrc: string;
  fallbackGradient: string;
  iconBg: string;
  icon: ComponentType<{ className?: string }>;
  leaderboardKey: LeaderboardKey;
  scoreSuffix: string;
  localBestKey: string;
}

interface GamesHubViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  gameFlags?: GameFlags;
}

const GAME_CATALOG: GameCatalogItem[] = [
  {
    id: 'tetris',
    title: 'Tetris Arena',
    subtitle: 'Real-time 1v1 & 4-player garbage battles or classic solo stacking',
    categoryLabel: 'Arcade',
    modeLabel: 'Solo & Multiplayer',
    categories: ['arcade', 'multiplayer', 'puzzle'],
    description:
      'Stack classic 10×20 tetrominoes solo or open a live room to duel friends on ONEWALL with real-time garbage line attacks.',
    bannerSrc: BANNER_TETRIS,
    fallbackGradient: 'from-indigo-950 via-slate-900 to-rose-950',
    iconBg: 'bg-indigo-600 text-white',
    icon: Grid2x2,
    leaderboardKey: 'tetris_solo',
    scoreSuffix: 'pts',
    localBestKey: 'onewall_tetris_best_',
  },
  {
    id: 'stickman',
    title: 'Stickman Running',
    subtitle: 'Rooftop endless runner with double-jumps, slides & coin combos',
    categoryLabel: 'Action & Runner',
    modeLabel: 'Endless Runner',
    categories: ['runner', 'arcade'],
    description:
      'Sprint across the skyline, double-jump over hurdles and spike traps, slide beneath drones, and set a new distance record.',
    bannerSrc: BANNER_STICKMAN,
    fallbackGradient: 'from-teal-950 via-slate-900 to-amber-950',
    iconBg: 'bg-emerald-600 text-white',
    icon: Footprints,
    leaderboardKey: 'stickman_run',
    scoreSuffix: 'pts',
    localBestKey: 'onewall_stickman_best_',
  },
  {
    id: '2048',
    title: '2048 Classic',
    subtitle: 'Slide and merge matching numbered tiles to reach 2048',
    categoryLabel: 'Puzzle & Logic',
    modeLabel: 'Single Player',
    categories: ['puzzle'],
    description:
      'Combine matching tiles on a 4×4 board using Arrow keys, WASD, or swipes. Includes move undo and personal high-score tracking.',
    bannerSrc: BANNER_2048,
    fallbackGradient: 'from-amber-900 via-orange-950 to-stone-900',
    iconBg: 'bg-amber-500 text-white',
    icon: Layers,
    leaderboardKey: 'puzzle_2048',
    scoreSuffix: 'pts',
    localBestKey: 'onewall_2048_best_',
  },
  {
    id: 'snake',
    title: 'Retro Snake',
    subtitle: 'Classic grid arcade chase with golden bonus fruit & speed tiers',
    categoryLabel: 'Arcade',
    modeLabel: 'Chill · Classic · Turbo',
    categories: ['arcade'],
    description:
      'Guide your snake across the arena, eat apples, snatch timed golden bonus fruit, and push your length record without crashing.',
    bannerSrc: BANNER_SNAKE,
    fallbackGradient: 'from-emerald-950 via-slate-900 to-teal-950',
    iconBg: 'bg-teal-600 text-white',
    icon: Gamepad2,
    leaderboardKey: 'retro_snake',
    scoreSuffix: 'pts',
    localBestKey: 'onewall_snake_best_',
  },
  {
    id: 'memory',
    title: 'Memory Flip',
    subtitle: 'Match hidden symbol pairs with combo streaks and timed clears',
    categoryLabel: 'Puzzle & Logic',
    modeLabel: '4×4 & 6×4 Modes',
    categories: ['puzzle'],
    description:
      'Flip cards cleanly on the table, build consecutive match streaks for bonus points, and clear 4×4 or 6×4 decks in record time.',
    bannerSrc: BANNER_MEMORY,
    fallbackGradient: 'from-blue-950 via-slate-900 to-indigo-950',
    iconBg: 'bg-[#1877F2] text-white',
    icon: Sparkles,
    leaderboardKey: 'memory_flip',
    scoreSuffix: 'pts',
    localBestKey: 'onewall_memory_best_',
  },
];

const CATEGORY_OPTIONS: Array<{ id: GameCategory; label: string }> = [
  { id: 'all', label: 'All Games' },
  { id: 'arcade', label: 'Arcade' },
  { id: 'runner', label: 'Action & Runner' },
  { id: 'puzzle', label: 'Puzzle & Logic' },
  { id: 'multiplayer', label: 'Multiplayer' },
];

const LEADERBOARD_TABS: Array<{
  key: LeaderboardKey;
  shortLabel: string;
  title: string;
  suffix: string;
}> = [
  { key: 'tetris_solo', shortLabel: 'Tetris Solo', title: 'Tetris Solo Top Scores', suffix: 'pts' },
  { key: 'tetris_multi', shortLabel: 'Tetris Arena', title: 'Tetris Arena Champions', suffix: 'wins' },
  { key: 'stickman_run', shortLabel: 'Runner', title: 'Stickman Top Runners', suffix: 'pts' },
  { key: 'puzzle_2048', shortLabel: '2048', title: '2048 Classic High Scores', suffix: 'pts' },
  { key: 'retro_snake', shortLabel: 'Snake', title: 'Retro Snake High Scores', suffix: 'pts' },
  { key: 'memory_flip', shortLabel: 'Memory', title: 'Memory Flip Best Clears', suffix: 'pts' },
];

function ResilientGameBanner({
  src,
  alt,
  fallbackGradient,
  icon: Icon,
  title,
  className = '',
}: {
  src: string;
  alt: string;
  fallbackGradient: string;
  icon: ComponentType<{ className?: string }>;
  title: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (failed) {
    return (
      <div
        className={`w-full h-full bg-gradient-to-br ${fallbackGradient} flex flex-col items-center justify-center gap-2 text-white/90 p-4 ${className}`}
      >
        <Icon className="w-10 h-10 opacity-85" aria-hidden="true" />
        <span className="text-xs font-semibold tracking-wide opacity-90">{title}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        if (e.currentTarget.naturalWidth === 0) setFailed(true);
      }}
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}

function PlayerAvatar({
  name,
  avatarUrl,
  sizeClass = 'w-8 h-8 text-xs',
}: {
  name: string;
  avatarUrl?: string | null;
  sizeClass?: string;
}) {
  const cleanAvatarUrl = sanitizeWebsiteAvatarUrl(avatarUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const initial = (name.trim().charAt(0) || 'P').toUpperCase();

  useEffect(() => {
    setImgFailed(false);
  }, [cleanAvatarUrl]);

  if (cleanAvatarUrl && !imgFailed) {
    return (
      <img
        src={cleanAvatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        onLoad={(e) => {
          if (e.currentTarget.naturalWidth === 0) setImgFailed(true);
        }}
        onError={() => setImgFailed(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0 bg-[#E4E6EB] dark:bg-[#3A3B3C]`}
      />
    );
  }

  return (
    <span
      className={`${sizeClass} rounded-full bg-[#1877F2]/15 text-[#1877F2] dark:bg-[#263951] dark:text-[#66A9FF] font-bold flex items-center justify-center shrink-0`}
    >
      {initial}
    </span>
  );
}

function readLocalBest(keyPrefix: string, userId: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    return Math.max(0, Number(window.localStorage.getItem(`${keyPrefix}${userId}`) || 0) || 0);
  } catch {
    return 0;
  }
}

export function GamesHubView({
  user,
  displayName,
  avatarUrl,
  gameFlags = DEFAULT_GAME_FLAGS,
}: GamesHubViewProps) {
  const [activeGame, setActiveGame] = useState<ActiveMiniGame>('hub');
  const [tetrisLaunchConfig, setTetrisLaunchConfig] = useState<{
    mode: 'solo' | 'multiplayer';
    roomCode?: string;
    launchSeq: number;
  }>({ mode: 'solo', launchSeq: 0 });

  const [section, setSection] = useState<DashboardSection>('home');
  const [category, setCategory] = useState<GameCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [featuredIndex, setFeaturedIndex] = useState(0);
  const [railLeaderboardKey, setRailLeaderboardKey] = useState<LeaderboardKey>('tetris_solo');
  const [fullLeaderboardKey, setFullLeaderboardKey] = useState<LeaderboardKey>('tetris_solo');
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [bookmarks, setBookmarks] = useState<PlayableGameId[]>(() => {
    if (typeof window === 'undefined') return ['tetris', 'stickman'];
    try {
      const raw = window.localStorage.getItem(`onewall_games_bookmarks_${user.id}`);
      if (!raw) return ['tetris', 'stickman'];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PlayableGameId[]) : ['tetris', 'stickman'];
    } catch {
      return ['tetris', 'stickman'];
    }
  });

  const [recentGames, setRecentGames] = useState<PlayableGameId[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = window.localStorage.getItem(`onewall_games_recent_${user.id}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? (parsed as PlayableGameId[]) : [];
    } catch {
      return [];
    }
  });

  const [localBests, setLocalBests] = useState<Record<PlayableGameId, number>>(() => ({
    tetris: readLocalBest('onewall_tetris_best_', user.id),
    stickman: readLocalBest('onewall_stickman_best_', user.id),
    '2048': readLocalBest('onewall_2048_best_', user.id),
    snake: readLocalBest('onewall_snake_best_', user.id),
    memory: readLocalBest('onewall_memory_best_', user.id),
  }));

  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [activeRoomsCount, setActiveRoomsCount] = useState(0);
  const [isRefreshingRooms, setIsRefreshingRooms] = useState(false);
  const [leaderboards, setLeaderboards] = useState<Record<LeaderboardKey, LeaderboardEntry[]>>({
    tetris_solo: [],
    tetris_multi: [],
    stickman_run: [],
    puzzle_2048: [],
    retro_snake: [],
    memory_flip: [],
  });

  const refreshLocalBests = useCallback(() => {
    setLocalBests({
      tetris: readLocalBest('onewall_tetris_best_', user.id),
      stickman: readLocalBest('onewall_stickman_best_', user.id),
      '2048': readLocalBest('onewall_2048_best_', user.id),
      snake: readLocalBest('onewall_snake_best_', user.id),
      memory: readLocalBest('onewall_memory_best_', user.id),
    });
    emitBadgeMetricsUpdated(user.id);
  }, [user.id]);

  const refreshStats = useCallback(async () => {
    setIsRefreshingRooms(true);
    try {
      const [lbRes, roomsRes] = await Promise.all([
        fetch('/api/games/leaderboard'),
        fetch('/api/games/tetris/rooms'),
      ]);
      if (lbRes.ok) {
        const data = (await lbRes.json()) as {
          leaderboards?: Partial<Record<LeaderboardKey, LeaderboardEntry[]>>;
          activeRoomsCount?: number;
        };
        if (data.leaderboards) {
          setLeaderboards((prev) => ({
            ...prev,
            ...data.leaderboards,
          }));
        }
        if (typeof data.activeRoomsCount === 'number') {
          setActiveRoomsCount(data.activeRoomsCount);
        }
      }
      if (roomsRes.ok) {
        const roomData = (await roomsRes.json()) as { rooms?: PublicRoomSummary[] };
        if (Array.isArray(roomData.rooms)) {
          setPublicRooms(roomData.rooms);
          setActiveRoomsCount(roomData.rooms.length);
        }
      }
    } catch {
      // Ignore network hiccup when static hosted
    } finally {
      setIsRefreshingRooms(false);
    }
  }, []);

  useEffect(() => {
    void refreshStats();
  }, [refreshStats]);

  useEffect(() => {
    if (activeGame === 'hub') {
      refreshLocalBests();
    }
  }, [activeGame, refreshLocalBests]);

  const toggleBookmark = useCallback(
    (gameId: PlayableGameId) => {
      setBookmarks((prev) => {
        const next = prev.includes(gameId)
          ? prev.filter((id) => id !== gameId)
          : [gameId, ...prev];
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              `onewall_games_bookmarks_${user.id}`,
              JSON.stringify(next),
            );
          } catch {
            // Ignore storage error
          }
        }
        return next;
      });
    },
    [user.id],
  );

  const enabledCatalog = useMemo(
    () =>
      GAME_CATALOG.filter((game) => {
        if (game.id === 'tetris') return gameFlags.tetris;
        if (game.id === 'stickman') return gameFlags.stickman;
        if (game.id === '2048') return gameFlags.game2048;
        if (game.id === 'snake') return gameFlags.snake;
        if (game.id === 'memory') return gameFlags.memory;
        return true;
      }),
    [gameFlags],
  );
  const multiplayerAllowed = gameFlags.tetris && gameFlags.multiplayerRooms;

  const launchGame = useCallback(
    (
      gameId: PlayableGameId,
      options?: { tetrisMode?: 'solo' | 'multiplayer'; roomCode?: string },
    ) => {
      if (!enabledCatalog.some((g) => g.id === gameId)) return;
      setRecentGames((prev) => {
        const next = [gameId, ...prev.filter((id) => id !== gameId)].slice(0, 5);
        if (typeof window !== 'undefined') {
          try {
            window.localStorage.setItem(
              `onewall_games_recent_${user.id}`,
              JSON.stringify(next),
            );
          } catch {
            // Ignore storage error
          }
        }
        return next;
      });

      if (gameId === 'tetris') {
        const nextMode =
          options?.tetrisMode === 'multiplayer' && multiplayerAllowed ? 'multiplayer' : 'solo';
        setTetrisLaunchConfig((prev) => ({
          mode: nextMode,
          roomCode: nextMode === 'multiplayer' ? options?.roomCode : undefined,
          launchSeq: prev.launchSeq + 1,
        }));
      }
      setActiveGame(gameId);
    },
    [enabledCatalog, multiplayerAllowed, user.id],
  );

  const submitScore = useCallback(
    async (game: LeaderboardKey, score: number, meta: string) => {
      refreshLocalBests();
      try {
        await fetch('/api/games/leaderboard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            game,
            userId: user.id,
            name: displayName,
            avatarUrl: avatarUrl || '',
            score,
            meta,
          }),
        });
        void refreshStats();
        emitBadgeMetricsUpdated(user.id);
      } catch {
        // Ignore leaderboard sync error
      }
    },
    [avatarUrl, displayName, refreshLocalBests, refreshStats, user.id],
  );

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enabledCatalog.filter((game) => {
      if (category !== 'all' && !game.categories.includes(category)) {
        return false;
      }
      if (!q) return true;
      return (
        game.title.toLowerCase().includes(q) ||
        game.categoryLabel.toLowerCase().includes(q) ||
        game.description.toLowerCase().includes(q)
      );
    });
  }, [category, enabledCatalog, searchQuery]);

  const featuredGames = useMemo(() => enabledCatalog.slice(0, 3), [enabledCatalog]);
  const currentFeatured = featuredGames.length > 0 ? featuredGames[featuredIndex % featuredGames.length] : null;

  const bookmarkedGames = useMemo(
    () =>
      bookmarks
        .map((id) => enabledCatalog.find((g) => g.id === id))
        .filter((g): g is GameCatalogItem => Boolean(g)),
    [bookmarks, enabledCatalog],
  );

  const recentCatalogGames = useMemo(
    () =>
      recentGames
        .map((id) => enabledCatalog.find((g) => g.id === id))
        .filter((g): g is GameCatalogItem => Boolean(g)),
    [enabledCatalog, recentGames],
  );

  const activeGameMeta = useMemo(
    () => enabledCatalog.find((g) => g.id === activeGame) || null,
    [activeGame, enabledCatalog],
  );

  const totalPersonalGamesPlayed = useMemo(() => {
    const withBest = Object.values(localBests).filter((v) => v > 0).length;
    return Math.max(recentGames.length, withBest);
  }, [localBests, recentGames.length]);

  const highestPersonalScore = useMemo(
    () => Math.max(0, ...Object.values(localBests)),
    [localBests],
  );

  const handleCopyInvite = async () => {
    try {
      const url = typeof window !== 'undefined' ? window.location.href : 'https://onewall.online/games';
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  // Active Game Canvas View (classic Facebook Games canvas header + game stage)
  if (activeGame !== 'hub' && activeGameMeta) {
    const GameIcon = activeGameMeta.icon;
    const isBookmarked = bookmarks.includes(activeGameMeta.id);

    return (
      <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1E21] dark:text-[#E4E6EB]">
        <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-4 sm:py-5 space-y-4 pb-12">
          {/* Classic Facebook Canvas Header */}
          <div className="rounded-xl glass-bar px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setActiveGame('hub')}
                className="min-h-[40px] px-3.5 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                <span>All Games</span>
              </button>

              <span
                className={`w-10 h-10 rounded-xl ${activeGameMeta.iconBg} flex items-center justify-center shrink-0 shadow-xs`}
              >
                <GameIcon className="w-5 h-5" aria-hidden="true" />
              </span>

              <div className="min-w-0">
                <h1 className="text-base sm:text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                  {activeGameMeta.title}
                </h1>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate">
                  {activeGameMeta.categoryLabel} · {activeGameMeta.modeLabel}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {activeGameMeta.id === 'tetris' && multiplayerAllowed && (
                <button
                  type="button"
                  onClick={() =>
                    launchGame('tetris', {
                      tetrisMode:
                        tetrisLaunchConfig.mode === 'multiplayer' ? 'solo' : 'multiplayer',
                    })
                  }
                  className="min-h-[40px] px-3.5 rounded-lg bg-[#1877F2]/12 hover:bg-[#1877F2]/20 border border-[#1877F2]/25 text-[#1877F2] dark:text-[#66A9FF] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors backdrop-blur-sm"
                >
                  <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>
                    {tetrisLaunchConfig.mode === 'multiplayer'
                      ? 'Switch to Solo'
                      : 'Multiplayer Rooms'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={() => toggleBookmark(activeGameMeta.id)}
                className={`min-h-[40px] px-3.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                  isBookmarked
                    ? 'bg-[#1877F2]/12 border border-[#1877F2]/25 text-[#1877F2] dark:text-[#66A9FF] backdrop-blur-sm'
                    : 'glass-subtle text-[#1C1E21] dark:text-[#E4E6EB] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                }`}
              >
                <Bookmark
                  className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
                <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
              </button>
            </div>
          </div>

          <Suspense
            fallback={
              <div className="rounded-2xl glass-surface p-12 text-center text-sm font-medium text-[#65676B] dark:text-[#B0B3B8]">
                Loading {activeGameMeta.title}...
              </div>
            }
          >
            {activeGame === 'tetris' && (
              <TetrisGame
                key={`tetris-${tetrisLaunchConfig.launchSeq}`}
                userId={user.id}
                displayName={displayName}
                avatarUrl={avatarUrl}
                initialMode={tetrisLaunchConfig.mode}
                initialRoomCode={tetrisLaunchConfig.roomCode}
                onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
              />
            )}
            {activeGame === 'stickman' && (
              <StickmanRunnerGame
                userId={user.id}
                onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
              />
            )}
            {activeGame === '2048' && (
              <Game2048
                userId={user.id}
                onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
              />
            )}
            {activeGame === 'snake' && (
              <SnakeGame
                userId={user.id}
                onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
              />
            )}
            {activeGame === 'memory' && (
              <MemoryMatchGame
                userId={user.id}
                onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
              />
            )}
          </Suspense>
        </div>
      </div>
    );
  }

  const railLeaderboardConfig =
    LEADERBOARD_TABS.find((t) => t.key === railLeaderboardKey) || LEADERBOARD_TABS[0];
  const fullLeaderboardConfig =
    LEADERBOARD_TABS.find((t) => t.key === fullLeaderboardKey) || LEADERBOARD_TABS[0];

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-transparent text-[#1C1E21] dark:text-[#E4E6EB]">
      <div className="max-w-[1380px] mx-auto px-3 sm:px-5 py-4 sm:py-5 pb-14">
        {/* Mobile & Tablet Compact Header + Tabs (< lg) */}
        <div className="lg:hidden space-y-3 mb-4">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <span className="w-9 h-9 rounded-xl bg-[#1877F2] text-white flex items-center justify-center shadow-xs">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="text-lg font-bold leading-tight text-[#1C1E21] dark:text-[#E4E6EB]">
                  Games
                </h1>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  ONEWALL Instant Arcade · <span className="tabular-nums">{activeRoomsCount}</span> live rooms
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="min-h-[38px] px-3 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5" />}
              <span>{copiedInvite ? 'Copied' : 'Invite'}</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-[#65676B] dark:text-[#B0B3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                if (section !== 'home') setSection('home');
              }}
              placeholder="Search games..."
              aria-label="Search games"
              className="w-full min-h-[44px] sm:min-h-[40px] pl-10 pr-9 rounded-full glass-input text-sm text-[#1C1E21] dark:text-[#E4E6EB] placeholder-[#65676B] dark:placeholder-[#B0B3B8] focus:outline-none focus:border-[#1877F2]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none pb-0.5">
            {(
              [
                { id: 'home', label: 'Play Games' },
                { id: 'your-games', label: 'Your Games' },
                ...(multiplayerAllowed
                  ? ([{ id: 'multiplayer', label: `Rooms (${activeRoomsCount})` }] as const)
                  : []),
                { id: 'leaderboards', label: 'Leaderboards' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSection(tab.id)}
                className={`min-h-[38px] px-3.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  section === tab.id
                    ? 'bg-[#1877F2] text-white'
                    : 'glass-subtle text-[#1C1E21] dark:text-[#E4E6EB]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {/* Classic 3-Column Facebook Games Shell */}
        <div className="flex items-start gap-5">
          {/* LEFT RAIL: Classic Facebook Games Sidebar (260px sticky) */}
          <aside className="hidden lg:flex lg:flex-col lg:w-[260px] shrink-0 sticky top-4 rounded-2xl glass-surface p-3.5 space-y-4">
            {/* Sidebar Header + Search */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2.5">
                  <span className="w-8 h-8 rounded-lg bg-[#1877F2] text-white flex items-center justify-center">
                    <Gamepad2 className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <h1 className="text-xl font-extrabold tracking-tight text-[#1C1E21] dark:text-[#E4E6EB]">
                    Games
                  </h1>
                </div>
              </div>

              <div className="relative">
                <Search
                  className="w-4 h-4 text-[#65676B] dark:text-[#B0B3B8] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (section !== 'home') setSection('home');
                  }}
                  placeholder="Search games..."
                  aria-label="Search games"
                  className="w-full min-h-[38px] pl-9 pr-8 rounded-full glass-input text-[13px] text-[#1C1E21] dark:text-[#E4E6EB] placeholder-[#65676B] dark:placeholder-[#B0B3B8] focus:outline-none focus:ring-2 focus:ring-[#1877F2]/40"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Primary Navigation */}
            <nav aria-label="Games navigation" className="space-y-1">
              {(
                [
                  { id: 'home', label: 'Play Games', icon: LayoutGrid, count: enabledCatalog.length },
                  { id: 'your-games', label: 'Your Games', icon: Bookmark, count: bookmarkedGames.length },
                  ...(multiplayerAllowed
                    ? ([{ id: 'multiplayer', label: 'Multiplayer Rooms', icon: Swords, count: activeRoomsCount }] as const)
                    : []),
                  { id: 'leaderboards', label: 'Leaderboards', icon: Trophy, count: null },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSection(item.id)}
                    className={`w-full min-h-[40px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[14px] font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#1877F2]/12 border border-[#1877F2]/20 text-[#1877F2] dark:text-[#66A9FF]'
                        : 'text-[#1C1E21] dark:text-[#E4E6EB] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                          active
                            ? 'bg-[#1877F2] text-white'
                            : 'bg-black/[0.06] dark:bg-white/[0.08] text-[#1C1E21] dark:text-[#E4E6EB]'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count !== null && (
                      <span className="text-xs font-mono tabular-nums opacity-75 shrink-0">
                        {item.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <hr className="border-black/[0.06] dark:border-white/[0.08]" />

            {/* Categories */}
            <div className="space-y-1">
              <h2 className="px-2.5 pb-1 text-xs font-bold text-[#65676B] dark:text-[#B0B3B8]">
                Categories
              </h2>
              {CATEGORY_OPTIONS.map((cat) => {
                const count =
                  cat.id === 'all'
                    ? enabledCatalog.length
                    : enabledCatalog.filter((g) =>
                        g.categories.includes(cat.id as Exclude<GameCategory, 'all'>),
                      ).length;
                const isSelected = section === 'home' && category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      setCategory(cat.id);
                      setSection('home');
                    }}
                    className={`w-full min-h-[36px] px-2.5 rounded-lg flex items-center justify-between gap-2 text-[13px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#1877F2]/12 text-[#1877F2] dark:text-[#66A9FF] font-semibold'
                        : 'text-[#1C1E21] dark:text-[#E4E6EB] hover:bg-black/[0.04] dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="truncate">{cat.label}</span>
                    <span className="text-xs font-mono tabular-nums text-[#65676B] dark:text-[#B0B3B8]">
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>

            <hr className="border-black/[0.06] dark:border-white/[0.08]" />

            {/* Classic Facebook Bookmarks Shortcuts */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between px-2.5">
                <h2 className="text-xs font-bold text-[#65676B] dark:text-[#B0B3B8]">
                  Your Shortcuts
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('your-games')}
                  className="text-xs font-semibold text-[#1877F2] dark:text-[#66A9FF] hover:underline cursor-pointer"
                >
                  Edit
                </button>
              </div>
              {bookmarkedGames.length === 0 ? (
                <p className="px-2.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Bookmark a game to pin quick shortcuts here.
                </p>
              ) : (
                bookmarkedGames.map((game) => {
                  const Icon = game.icon;
                  return (
                    <button
                      key={game.id}
                      type="button"
                      onClick={() => launchGame(game.id)}
                      className="w-full min-h-[38px] px-2 rounded-lg flex items-center gap-2.5 text-left hover:bg-black/[0.04] dark:hover:bg-white/[0.06] cursor-pointer transition-colors"
                    >
                      <span
                        className={`w-7 h-7 rounded-lg ${game.iconBg} flex items-center justify-center shrink-0`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      </span>
                      <span className="text-[13px] font-semibold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                        {game.title}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* CENTER STAGE: Main Facebook App Center Content */}
          <main className="flex-1 min-w-0 space-y-5">
            {section === 'home' && (
              <>
                {/* Classic Facebook App Center Featured Spotlight Carousel */}
                {!searchQuery && category === 'all' && currentFeatured && (
                  <section
                    aria-label="Featured Game"
                    className="relative rounded-2xl overflow-hidden bg-slate-900 border border-black/[0.08] dark:border-white/[0.12] shadow-lg"
                  >
                    <div className="relative aspect-[16/9] sm:aspect-[21/9] w-full overflow-hidden">
                      <ResilientGameBanner
                        src={currentFeatured.bannerSrc}
                        alt={currentFeatured.title}
                        fallbackGradient={currentFeatured.fallbackGradient}
                        icon={currentFeatured.icon}
                        title={currentFeatured.title}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/40 to-black/15" />

                      {/* Slide Controls */}
                      <div className="absolute top-3 right-3 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            setFeaturedIndex(
                              (prev) => (prev - 1 + featuredGames.length) % featuredGames.length,
                            )
                          }
                          aria-label="Previous featured game"
                          className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setFeaturedIndex((prev) => (prev + 1) % featuredGames.length)
                          }
                          aria-label="Next featured game"
                          className="w-8 h-8 rounded-full bg-black/55 hover:bg-black/75 text-white flex items-center justify-center cursor-pointer transition-colors"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Featured Lockup */}
                      <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div className="flex items-start sm:items-center gap-3.5 min-w-0">
                          <span
                            className={`w-12 h-12 sm:w-14 sm:h-14 rounded-xl ${currentFeatured.iconBg} flex items-center justify-center shrink-0 shadow-md ring-2 ring-white/20`}
                          >
                            <currentFeatured.icon className="w-6 h-6 sm:w-7 sm:h-7" aria-hidden="true" />
                          </span>
                          <div className="min-w-0 text-white">
                            <p className="text-xs font-medium text-white/80">
                              Featured Game · {currentFeatured.categoryLabel} · {currentFeatured.modeLabel}
                            </p>
                            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight truncate">
                              {currentFeatured.title}
                            </h2>
                            <p className="text-xs sm:text-sm text-white/85 line-clamp-1 mt-0.5 max-w-xl">
                              {currentFeatured.subtitle}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              launchGame(currentFeatured.id, {
                                tetrisMode: currentFeatured.id === 'tetris' ? 'solo' : undefined,
                              })
                            }
                            className="min-h-[42px] px-5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-sm font-bold whitespace-nowrap cursor-pointer transition-colors shadow-xs"
                          >
                            Play Now
                          </button>
                          {currentFeatured.id === 'tetris' && multiplayerAllowed && (
                            <button
                              type="button"
                              onClick={() =>
                                launchGame('tetris', { tetrisMode: 'multiplayer' })
                              }
                              className="min-h-[42px] px-4 rounded-lg bg-white/15 hover:bg-white/25 backdrop-blur-xs text-white text-sm font-semibold whitespace-nowrap cursor-pointer transition-colors"
                            >
                              Multiplayer
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Minimal Carousel Dots Bar */}
                    <div className="bg-white/75 dark:bg-zinc-900/75 backdrop-blur-xl px-4 py-2 flex items-center justify-between gap-2 border-t border-black/[0.06] dark:border-white/[0.08]">
                      <div className="flex items-center gap-2">
                        {featuredGames.map((item, idx) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setFeaturedIndex(idx)}
                            aria-label={`Feature ${item.title}`}
                            className={`h-2 rounded-full transition-all cursor-pointer ${
                              featuredIndex % featuredGames.length === idx
                                ? 'w-6 bg-[#1877F2]'
                                : 'w-2 bg-[#CED0D4] dark:bg-[#4E4F50] hover:bg-[#8A8D91]'
                            }`}
                          />
                        ))}
                      </div>
                      <span className="text-xs text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
                        {activeRoomsCount} active Tetris {activeRoomsCount === 1 ? 'room' : 'rooms'}
                      </span>
                    </div>
                  </section>
                )}

                {/* Continue Playing (if user has played any game) */}
                {recentCatalogGames.length > 0 && !searchQuery && category === 'all' && (
                  <section aria-label="Recently played games" className="space-y-2.5">
                    <div className="flex items-center justify-between px-0.5">
                      <h2 className="text-base font-bold text-[#1C1E21] dark:text-[#E4E6EB] flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#1877F2]" aria-hidden="true" />
                        <span>Continue Playing</span>
                      </h2>
                      <button
                        type="button"
                        onClick={() => setSection('your-games')}
                        className="text-xs font-semibold text-[#1877F2] dark:text-[#66A9FF] hover:underline cursor-pointer"
                      >
                        See All
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {recentCatalogGames.slice(0, 3).map((game) => {
                        const Icon = game.icon;
                        const best = localBests[game.id];
                        return (
                          <div
                            key={`recent-${game.id}`}
                            className="glass-surface rounded-2xl p-3 flex items-center justify-between gap-3 shadow-xs"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <span
                                className={`w-11 h-11 rounded-xl ${game.iconBg} flex items-center justify-center shrink-0`}
                              >
                                <Icon className="w-5 h-5" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                                  {game.title}
                                </h3>
                                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate tabular-nums">
                                  {best > 0
                                    ? `Best ${best.toLocaleString()} ${game.scoreSuffix}`
                                    : game.categoryLabel}
                                </p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => launchGame(game.id)}
                              className="min-h-[36px] px-3.5 rounded-lg bg-[#1877F2]/12 hover:bg-[#1877F2]/20 border border-[#1877F2]/20 text-[#1877F2] dark:text-[#66A9FF] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                            >
                              Play
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* Classic Facebook App Center Recommended Games Grid */}
                <section aria-label="Recommended games" className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                    <div>
                      <h2 className="text-base sm:text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                        {searchQuery
                          ? `Results for "${searchQuery}"`
                          : category === 'all'
                            ? 'Recommended Games'
                            : CATEGORY_OPTIONS.find((c) => c.id === category)?.label || 'Games'}
                      </h2>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                        Instant play right inside ONEWALL · High scores saved automatically
                      </p>
                    </div>

                    {/* Mobile Category Filter Strip */}
                    <div className="flex lg:hidden items-center gap-1 overflow-x-auto scrollbar-none max-w-full">
                      {CATEGORY_OPTIONS.map((cat) => (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => setCategory(cat.id)}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                            category === cat.id
                              ? 'bg-[#1877F2]/12 border border-[#1877F2]/25 text-[#1877F2] dark:text-[#66A9FF]'
                              : 'glass-subtle text-[#65676B] dark:text-[#B0B3B8]'
                          }`}
                        >
                          {cat.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {filteredGames.length === 0 ? (
                    <div className="glass-surface rounded-2xl p-8 text-center space-y-3">
                      <p className="text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                        No games matched your filter
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setCategory('all');
                        }}
                        className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold cursor-pointer"
                      >
                        Show All Games
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-3 gap-4">
                      {filteredGames.map((game) => {
                        const Icon = game.icon;
                        const isBookmarked = bookmarks.includes(game.id);
                        const personalBest = localBests[game.id];
                        return (
                          <article
                            key={game.id}
                            className="glass-surface rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition-shadow"
                          >
                            <div>
                              <button
                                type="button"
                                onClick={() => launchGame(game.id)}
                                className="block w-full aspect-video overflow-hidden bg-slate-900 cursor-pointer text-left"
                              >
                                <ResilientGameBanner
                                  src={game.bannerSrc}
                                  alt={game.title}
                                  fallbackGradient={game.fallbackGradient}
                                  icon={game.icon}
                                  title={game.title}
                                  className="hover:scale-[1.03] transition-transform duration-200"
                                />
                              </button>

                              <div className="p-4 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-center gap-2.5 min-w-0">
                                    <span
                                      className={`w-10 h-10 rounded-xl ${game.iconBg} flex items-center justify-center shrink-0 shadow-xs`}
                                    >
                                      <Icon className="w-5 h-5" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0">
                                      <h3 className="text-[15px] font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                                        {game.title}
                                      </h3>
                                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate">
                                        {game.categoryLabel} · {game.modeLabel}
                                      </p>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => toggleBookmark(game.id)}
                                    aria-label={
                                      isBookmarked
                                        ? `Remove ${game.title} bookmark`
                                        : `Bookmark ${game.title}`
                                    }
                                    className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
                                      isBookmarked
                                        ? 'bg-[#1877F2]/12 text-[#1877F2] dark:text-[#66A9FF]'
                                        : 'text-[#65676B] dark:text-[#B0B3B8] hover:bg-black/[0.05] dark:hover:bg-white/[0.08]'
                                    }`}
                                  >
                                    <Bookmark
                                      className={`w-4 h-4 ${isBookmarked ? 'fill-current' : ''}`}
                                    />
                                  </button>
                                </div>

                                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] leading-relaxed line-clamp-2">
                                  {game.description}
                                </p>
                              </div>
                            </div>

                            <div className="px-4 pb-4 pt-1 space-y-2.5">
                              <div className="flex items-center justify-between text-xs text-[#65676B] dark:text-[#B0B3B8]">
                                <span>Personal Best</span>
                                <span className="font-mono font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                                  {personalBest > 0
                                    ? `${personalBest.toLocaleString()} ${game.scoreSuffix}`
                                    : 'No score yet'}
                                </span>
                              </div>

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => launchGame(game.id)}
                                  className="flex-1 min-h-[40px] px-4 rounded-lg bg-[#1877F2]/12 hover:bg-[#1877F2]/20 border border-[#1877F2]/20 text-[#1877F2] dark:text-[#66A9FF] text-xs font-bold whitespace-nowrap cursor-pointer transition-colors"
                                >
                                  Play
                                </button>
                                {game.id === 'tetris' && multiplayerAllowed && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      launchGame('tetris', { tetrisMode: 'multiplayer' })
                                    }
                                    className="min-h-[40px] px-3 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#1C1E21] dark:text-[#E4E6EB] text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors"
                                  >
                                    Rooms
                                  </button>
                                )}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}

            {/* YOUR GAMES VIEW */}
            {section === 'your-games' && (
              <section className="space-y-5">
                <div className="glass-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                  <div className="flex items-center gap-3.5">
                    <PlayerAvatar
                      name={displayName}
                      avatarUrl={avatarUrl}
                      sizeClass="w-12 h-12 text-base"
                    />
                    <div>
                      <h2 className="text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                        {displayName}&apos;s Games
                      </h2>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
                        {bookmarkedGames.length} bookmarked · {totalPersonalGamesPlayed} played · Top score{' '}
                        {highestPersonalScore.toLocaleString()} pts
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSection('home')}
                    className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold whitespace-nowrap cursor-pointer"
                  >
                    Browse All Games
                  </button>
                </div>

                {/* Bookmarked Games */}
                <div className="space-y-3">
                  <h3 className="text-base font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                    Bookmarked Games
                  </h3>
                  {bookmarkedGames.length === 0 ? (
                    <div className="glass-surface rounded-2xl p-6 text-center space-y-2">
                      <p className="text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                        No bookmarked games yet
                      </p>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                        Click the bookmark icon on any game to pin it to your shortcuts.
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {bookmarkedGames.map((game) => {
                        const Icon = game.icon;
                        const best = localBests[game.id];
                        return (
                          <div
                            key={`saved-${game.id}`}
                            className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span
                                className={`w-12 h-12 rounded-xl ${game.iconBg} flex items-center justify-center shrink-0`}
                              >
                                <Icon className="w-6 h-6" aria-hidden="true" />
                              </span>
                              <div className="min-w-0">
                                <h4 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                                  {game.title}
                                </h4>
                                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate tabular-nums">
                                  {game.categoryLabel} ·{' '}
                                  {best > 0
                                    ? `Best ${best.toLocaleString()} ${game.scoreSuffix}`
                                    : 'No personal record yet'}
                                </p>
                              </div>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => launchGame(game.id)}
                                className="min-h-[38px] px-3.5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold cursor-pointer"
                              >
                                Play
                              </button>
                              <button
                                type="button"
                                onClick={() => toggleBookmark(game.id)}
                                aria-label={`Remove ${game.title} bookmark`}
                                className="w-9 h-9 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-[#65676B] dark:text-[#B0B3B8] flex items-center justify-center cursor-pointer transition-colors"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Personal Best Summary Table */}
                <div className="glass-surface rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                    <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                      Personal High Scores
                    </h3>
                  </div>
                  <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                    {enabledCatalog.map((game) => {
                      const Icon = game.icon;
                      const best = localBests[game.id];
                      return (
                        <div
                          key={`best-${game.id}`}
                          className="px-4 py-3 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-8 h-8 rounded-lg ${game.iconBg} flex items-center justify-center shrink-0`}
                            >
                              <Icon className="w-4 h-4" aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                                {game.title}
                              </div>
                              <div className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                                {game.categoryLabel}
                              </div>
                            </div>
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="font-mono text-sm font-bold tabular-nums text-[#1C1E21] dark:text-[#E4E6EB]">
                              {best > 0 ? `${best.toLocaleString()} ${game.scoreSuffix}` : '—'}
                            </span>
                            <button
                              type="button"
                              onClick={() => launchGame(game.id)}
                              className="min-h-[34px] px-3 rounded-lg bg-[#1877F2]/12 hover:bg-[#1877F2]/20 text-[#1877F2] dark:text-[#66A9FF] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              Play
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}

            {/* MULTIPLAYER ROOMS VIEW */}
            {section === 'multiplayer' && !multiplayerAllowed && (
              <section className="glass-surface rounded-2xl p-8 text-center space-y-2">
                <h2 className="text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                  Multiplayer Rooms Paused
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Multiplayer Tetris rooms are currently paused by an administrator.
                </p>
              </section>
            )}
            {section === 'multiplayer' && multiplayerAllowed && (
              <section className="space-y-4">
                <div className="glass-surface rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                  <div>
                    <h2 className="text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                      Tetris Arena Multiplayer Lobby
                    </h2>
                    <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] mt-0.5">
                      Create a room or join an active ONEWALL table for live garbage-line duels
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void refreshStats()}
                      disabled={isRefreshingRooms}
                      className="min-h-[40px] px-3.5 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${isRefreshingRooms ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => launchGame('tetris', { tetrisMode: 'multiplayer' })}
                      className="min-h-[40px] px-4 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      <span>Open Multiplayer Arena</span>
                    </button>
                  </div>
                </div>

                {publicRooms.length === 0 ? (
                  <div className="glass-surface rounded-2xl p-8 text-center space-y-3 shadow-xs">
                    <Users className="w-8 h-8 text-[#1877F2] mx-auto" aria-hidden="true" />
                    <div className="space-y-1">
                      <h3 className="text-base font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                        No public rooms open right now
                      </h3>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] max-w-md mx-auto">
                        Start a new Tetris Arena room and invite friends on ONEWALL with your 6-letter room code.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => launchGame('tetris', { tetrisMode: 'multiplayer' })}
                      className="min-h-[40px] px-5 rounded-lg bg-[#1877F2] hover:bg-[#166FE5] text-white text-xs font-bold cursor-pointer"
                    >
                      Host a Room
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {publicRooms.map((room) => (
                      <div
                        key={room.code}
                        className="glass-surface rounded-2xl p-4 flex items-center justify-between gap-3 shadow-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                            {room.name}
                          </h3>
                          <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate tabular-nums">
                            Host: {room.hostName} · {room.playerCount}/{room.maxPlayers} players ·{' '}
                            <span className="capitalize">{room.status}</span>
                          </p>
                          <p className="text-[11px] font-mono text-[#1877F2] dark:text-[#66A9FF]">
                            Code: {room.code}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            launchGame('tetris', {
                              tetrisMode: 'multiplayer',
                              roomCode: room.code,
                            })
                          }
                          className="min-h-[38px] px-4 rounded-lg bg-[#E7F3FF] dark:bg-[#263951] hover:bg-[#DBE7F2] text-[#1877F2] dark:text-[#66A9FF] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {room.status === 'playing' ? 'Spectate' : 'Join Room'}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* LEADERBOARDS VIEW */}
            {section === 'leaderboards' && (
              <section className="space-y-4">
                <div className="glass-surface rounded-2xl p-4 space-y-3 shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-lg font-bold text-[#1C1E21] dark:text-[#E4E6EB]">
                        ONEWALL Community Leaderboards
                      </h2>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                        Top scores across every instant game on ONEWALL
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void refreshStats()}
                      className="min-h-[36px] px-3 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Refresh</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {LEADERBOARD_TABS.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setFullLeaderboardKey(tab.key)}
                        className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                          fullLeaderboardKey === tab.key
                            ? 'bg-[#1877F2] text-white'
                            : 'glass-subtle text-[#65676B] dark:text-[#B0B3B8] hover:text-[#1C1E21] dark:hover:text-white'
                        }`}
                      >
                        {tab.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="glass-surface rounded-2xl overflow-hidden shadow-xs">
                  <div className="px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08] flex items-center justify-between">
                    <h3 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                      <span>{fullLeaderboardConfig.title}</span>
                    </h3>
                    <span className="text-xs text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
                      {leaderboards[fullLeaderboardKey].length} ranked
                    </span>
                  </div>

                  {leaderboards[fullLeaderboardKey].length === 0 ? (
                    <div className="p-8 text-center space-y-3">
                      <p className="text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB]">
                        No scores recorded yet for {fullLeaderboardConfig.shortLabel}
                      </p>
                      <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                        Play a round now to claim the #1 spot on ONEWALL!
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                      {leaderboards[fullLeaderboardKey].map((entry, idx) => (
                        <div
                          key={entry.userId}
                          className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-black/[0.03] dark:hover:bg-white/[0.04] transition-colors"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className={`w-6 text-center font-mono text-xs font-bold tabular-nums ${
                                idx === 0
                                  ? 'text-amber-500'
                                  : idx === 1
                                    ? 'text-slate-500 dark:text-slate-300'
                                    : idx === 2
                                      ? 'text-amber-700 dark:text-amber-400'
                                      : 'text-[#65676B] dark:text-[#B0B3B8]'
                              }`}
                            >
                              #{idx + 1}
                            </span>
                            <PlayerAvatar
                              name={entry.name}
                              avatarUrl={entry.avatarUrl}
                              sizeClass="w-8 h-8 text-xs"
                            />
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                                {entry.name}
                              </div>
                              {entry.meta && (
                                <div className="text-xs text-[#65676B] dark:text-[#B0B3B8] truncate">
                                  {entry.meta}
                                </div>
                              )}
                            </div>
                          </div>
                          <span className="font-mono text-sm font-bold tabular-nums text-[#1877F2] dark:text-[#66A9FF] shrink-0">
                            {fullLeaderboardKey === 'tetris_multi'
                              ? `${entry.wins}W`
                              : `${entry.score.toLocaleString()} ${fullLeaderboardConfig.suffix}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}
          </main>

          {/* RIGHT RAIL: Classic Facebook Games Activity Ticker & Top Players (300px sticky on xl) */}
          <aside className="hidden xl:flex xl:flex-col xl:w-[300px] shrink-0 sticky top-4 space-y-4">
            {/* Your Player Card */}
            <div className="glass-surface rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center gap-3">
                <PlayerAvatar
                  name={displayName}
                  avatarUrl={avatarUrl}
                  sizeClass="w-10 h-10 text-sm"
                />
                <div className="min-w-0">
                  <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                    {displayName}
                  </h2>
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
                    {totalPersonalGamesPlayed} games played · {bookmarkedGames.length} saved
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleCopyInvite()}
                className="w-full min-h-[36px] px-3 rounded-lg glass-subtle hover:bg-black/[0.05] dark:hover:bg-white/[0.08] text-xs font-semibold text-[#1C1E21] dark:text-[#E4E6EB] inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                {copiedInvite ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Invite Link Copied</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-3.5 h-3.5" />
                    <span>Challenge Friends on ONEWALL</span>
                  </>
                )}
              </button>
            </div>

            {/* Live Multiplayer Tables */}
            <div className="glass-surface rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] flex items-center gap-1.5">
                  <Swords className="w-4 h-4 text-[#1877F2]" aria-hidden="true" />
                  <span>Live Arena Rooms</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('multiplayer')}
                  className="text-xs font-semibold text-[#1877F2] dark:text-[#66A9FF] hover:underline cursor-pointer"
                >
                  See All
                </button>
              </div>

              {publicRooms.length === 0 ? (
                <div className="space-y-2.5">
                  <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] leading-relaxed">
                    No active Tetris tables yet. Open a room to duel friends live.
                  </p>
                  <button
                    type="button"
                    onClick={() => launchGame('tetris', { tetrisMode: 'multiplayer' })}
                    className="w-full min-h-[36px] rounded-lg bg-[#1877F2]/12 hover:bg-[#1877F2]/20 border border-[#1877F2]/20 text-[#1877F2] dark:text-[#66A9FF] text-xs font-bold cursor-pointer transition-colors"
                  >
                    Create Multiplayer Room
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {publicRooms.slice(0, 4).map((room) => (
                    <div
                      key={room.code}
                      className="flex items-center justify-between gap-2 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                          {room.name}
                        </div>
                        <div className="text-[11px] text-[#65676B] dark:text-[#B0B3B8] truncate tabular-nums">
                          {room.hostName} · {room.playerCount}/{room.maxPlayers}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          launchGame('tetris', {
                            tetrisMode: 'multiplayer',
                            roomCode: room.code,
                          })
                        }
                        className="min-h-[30px] px-2.5 rounded-md bg-[#1877F2]/12 text-[#1877F2] dark:text-[#66A9FF] text-[11px] font-bold shrink-0 cursor-pointer"
                      >
                        Join
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Community Top Players Widget */}
            <div className="glass-surface rounded-2xl p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[#1C1E21] dark:text-[#E4E6EB] flex items-center gap-1.5">
                  <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                  <span>Top Players</span>
                </h2>
                <button
                  type="button"
                  onClick={() => setSection('leaderboards')}
                  className="text-xs font-semibold text-[#1877F2] dark:text-[#66A9FF] hover:underline cursor-pointer"
                >
                  Full Table
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1 p-1 rounded-lg glass-subtle">
                {(
                  [
                    { key: 'tetris_solo', label: 'Tetris' },
                    { key: 'stickman_run', label: 'Runner' },
                    { key: 'puzzle_2048', label: '2048' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setRailLeaderboardKey(tab.key)}
                    className={`py-1 rounded-md text-[11px] font-semibold cursor-pointer transition-colors ${
                      railLeaderboardKey === tab.key
                        ? 'bg-white/85 dark:bg-white/15 text-[#1877F2] dark:text-[#66A9FF] shadow-xs backdrop-blur-sm'
                        : 'text-[#65676B] dark:text-[#B0B3B8]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {leaderboards[railLeaderboardKey].length === 0 ? (
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8] py-2">
                  No scores recorded yet. Play a round to claim #1!
                </p>
              ) : (
                <div className="space-y-2">
                  {leaderboards[railLeaderboardKey].slice(0, 5).map((entry, idx) => (
                    <div
                      key={entry.userId}
                      className="flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono font-bold w-4 text-[#65676B] dark:text-[#B0B3B8] tabular-nums">
                          #{idx + 1}
                        </span>
                        <PlayerAvatar
                          name={entry.name}
                          avatarUrl={entry.avatarUrl}
                          sizeClass="w-6 h-6 text-[10px]"
                        />
                        <span className="font-semibold text-[#1C1E21] dark:text-[#E4E6EB] truncate">
                          {entry.name}
                        </span>
                      </div>
                      <span className="font-mono font-bold tabular-nums text-[#1877F2] dark:text-[#66A9FF] shrink-0">
                        {entry.score.toLocaleString()} {railLeaderboardConfig.suffix}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}
