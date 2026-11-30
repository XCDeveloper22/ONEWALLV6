import type { User } from '@supabase/supabase-js';
import {
  ArrowLeft,
  Footprints,
  Gamepad2,
  Grid2x2,
  Swords,
  Trophy,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { StickmanRunnerGame } from './games/StickmanRunnerGame';
import { TetrisGame } from './games/TetrisGame';

export type ActiveMiniGame = 'hub' | 'tetris' | 'stickman';

interface LeaderboardEntry {
  userId: string;
  name: string;
  avatarUrl: string;
  score: number;
  wins: number;
  meta: string;
}

interface GamesHubViewProps {
  user: User;
  displayName: string;
  avatarUrl: string | null;
}

export function GamesHubView({ user, displayName, avatarUrl }: GamesHubViewProps) {
  const [activeGame, setActiveGame] = useState<ActiveMiniGame>('hub');
  const [activeRoomsCount, setActiveRoomsCount] = useState(0);
  const [leaderboards, setLeaderboards] = useState<{
    tetris_solo: LeaderboardEntry[];
    tetris_multi: LeaderboardEntry[];
    stickman_run: LeaderboardEntry[];
  }>({
    tetris_solo: [],
    tetris_multi: [],
    stickman_run: [],
  });

  const refreshStats = useCallback(async () => {
    try {
      const res = await fetch('/api/games/leaderboard');
      if (!res.ok) return;
      const data = (await res.json()) as {
        leaderboards?: typeof leaderboards;
        activeRoomsCount?: number;
      };
      if (data.leaderboards) setLeaderboards(data.leaderboards);
      if (typeof data.activeRoomsCount === 'number') setActiveRoomsCount(data.activeRoomsCount);
    } catch {
      // Ignore network hiccup
    }
  }, []);

  useEffect(() => {
    void refreshStats();
  }, [refreshStats]);

  const submitScore = useCallback(
    async (
      game: 'tetris_solo' | 'tetris_multi' | 'stickman_run',
      score: number,
      meta: string,
    ) => {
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
      } catch {
        // Ignore leaderboard sync error
      }
    },
    [avatarUrl, displayName, refreshStats, user.id],
  );

  return (
    <div className="flex-1 min-h-0 overflow-y-auto bg-[#FCF9FA] dark:bg-zinc-950 text-[#1C1014] dark:text-zinc-100">
      <div className="max-w-5xl mx-auto px-3.5 sm:px-6 py-4 sm:py-6 space-y-5 pb-12">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {activeGame !== 'hub' && (
              <button
                type="button"
                onClick={() => setActiveGame('hub')}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 hover:bg-[#FAF3F5] dark:hover:bg-zinc-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Arcade Hub</span>
              </button>
            )}
            <div className="flex items-center gap-2.5">
              <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#6B0F2B] to-[#9F1239] text-white flex items-center justify-center shadow-xs">
                <Gamepad2 className="w-5 h-5" aria-hidden="true" />
              </span>
              <div>
                <h1 className="font-serif text-xl sm:text-2xl font-bold leading-tight">
                  {activeGame === 'tetris'
                    ? 'Tetris Arena'
                    : activeGame === 'stickman'
                      ? 'Stickman Running'
                      : 'ONEWALL Mini Games'}
                </h1>
                <p className="text-xs text-[#5C434B] dark:text-zinc-400">
                  {activeGame === 'tetris'
                    ? 'Classic solo stacking & live multiplayer garbage battles'
                    : activeGame === 'stickman'
                      ? 'Dodge hurdles, slide under drones & collect coins'
                      : 'Play Solo or Multiplayer Tetris and Stickman Running'}
                </p>
              </div>
            </div>
          </div>

          {activeGame === 'hub' && (
            <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 text-xs font-semibold">
              <Users className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span className="tabular-nums">{activeRoomsCount} live Tetris room(s)</span>
            </div>
          )}
        </div>

        {activeGame === 'tetris' ? (
          <TetrisGame
            userId={user.id}
            displayName={displayName}
            avatarUrl={avatarUrl}
            onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
          />
        ) : activeGame === 'stickman' ? (
          <StickmanRunnerGame
            userId={user.id}
            onScoreSubmitted={(game, score, meta) => void submitScore(game, score, meta)}
          />
        ) : (
          <div className="space-y-6">
            {/* Two Arcade Cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Tetris Card */}
              <div className="rounded-3xl p-5 bg-[#0f172a] border border-slate-800 text-white flex flex-col justify-between gap-5 shadow-lg">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-11 h-11 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 text-indigo-300 flex items-center justify-center">
                      <Grid2x2 className="w-6 h-6" aria-hidden="true" />
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-300 text-[11px] font-bold">
                      <Swords className="w-3 h-3" />
                      Solo + Multiplayer
                    </span>
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">Tetris Arena</h2>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Play classic 10×20 Solo Tetris or create a live Multiplayer room to duel
                      friends on ONEWALL with real-time garbage line attacks.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveGame('tetris')}
                  className="w-full min-h-[46px] rounded-2xl bg-[#881337] hover:bg-[#9F1239] text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  Play Tetris
                </button>
              </div>

              {/* Stickman Running Card */}
              <div className="rounded-3xl p-5 bg-[#0f172a] border border-slate-800 text-white flex flex-col justify-between gap-5 shadow-lg">
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 flex items-center justify-center">
                      <Footprints className="w-6 h-6" aria-hidden="true" />
                    </span>
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-bold">
                      Endless Runner
                    </span>
                  </div>
                  <div>
                    <h2 className="text-xl font-extrabold text-white">Stickman Running</h2>
                    <p className="text-xs text-slate-300 mt-1 leading-relaxed">
                      Sprint across the skyline! Double-jump over hurdles and spike traps, slide
                      under drones, grab coins, and chase a new distance record.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveGame('stickman')}
                  className="w-full min-h-[46px] rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold cursor-pointer transition-colors"
                >
                  Play Stickman Running
                </button>
              </div>
            </div>

            {/* Community Leaderboards */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {(
                [
                  {
                    key: 'tetris_solo',
                    title: 'Tetris Solo Top Scores',
                    entries: leaderboards.tetris_solo,
                    suffix: 'pts',
                  },
                  {
                    key: 'tetris_multi',
                    title: 'Tetris Arena Champions',
                    entries: leaderboards.tetris_multi,
                    suffix: 'wins',
                  },
                  {
                    key: 'stickman_run',
                    title: 'Stickman Top Runners',
                    entries: leaderboards.stickman_run,
                    suffix: 'pts',
                  },
                ] as const
              ).map((board) => (
                <div
                  key={board.key}
                  className="p-4 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E7D5DA] dark:border-zinc-800 space-y-3"
                >
                  <div className="flex items-center gap-2">
                    <Trophy className="w-4 h-4 text-amber-500" aria-hidden="true" />
                    <h3 className="text-sm font-bold text-[#1C1014] dark:text-zinc-100">
                      {board.title}
                    </h3>
                  </div>

                  {board.entries.length === 0 ? (
                    <p className="text-xs text-[#6F545D] dark:text-zinc-400 py-3">
                      No scores recorded yet. Set the first record!
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {board.entries.slice(0, 5).map((entry, idx) => (
                        <div
                          key={entry.userId}
                          className="flex items-center justify-between gap-2 text-xs py-1 px-2 rounded-lg bg-[#FCF9FA] dark:bg-zinc-950"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-mono font-bold text-[#881337] dark:text-rose-400 w-4">
                              #{idx + 1}
                            </span>
                            <span className="font-semibold truncate text-[#1C1014] dark:text-zinc-100">
                              {entry.name}
                            </span>
                          </div>
                          <span className="font-mono font-bold tabular-nums text-[#5C434B] dark:text-zinc-300 shrink-0">
                            {board.key === 'tetris_multi'
                              ? `${entry.wins}W`
                              : `${entry.score.toLocaleString()} ${board.suffix}`}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
