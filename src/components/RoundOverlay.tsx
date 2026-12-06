import type { GameState } from '../engine/types';
import { getThemePack } from '../themes';

export interface RoundOverlayProps {
  gameState: GameState;
  themeId?: string;
  isHost: boolean;
  onStartNextRound?: () => void;
  onPlayAgain?: () => void;
  onReturnToLobby?: () => void;
}

export function RoundOverlay({
  gameState,
  themeId,
  isHost,
  onStartNextRound,
  onPlayAgain,
  onReturnToLobby,
}: RoundOverlayProps) {
  const isRoundOver = gameState.matchPhase === 'ROUND_OVER';
  const isMatchOver = gameState.matchPhase === 'MATCH_OVER';

  if (!isRoundOver && !isMatchOver) {
    return null;
  }

  const theme = getThemePack(themeId);
  const robots = gameState.seatOrder
    .map((id) => gameState.robots[id])
    .filter((robot): robot is NonNullable<typeof robot> => Boolean(robot));

  const rankedRobots = [...robots].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.totalKos !== a.totalKos) return b.totalKos - a.totalKos;
    return (
      gameState.seatOrder.indexOf(a.id) - gameState.seatOrder.indexOf(b.id)
    );
  });

  const winnerIds = new Set(
    isMatchOver
      ? gameState.matchWinnerIds
      : (gameState.lastRoundSummary?.winnerIds ?? []),
  );

  const koEvents = gameState.lastRoundSummary?.koAwardEvents ?? [];
  const crownIcon = theme.botIcons.crown;

  return (
    <div
      data-testid={isMatchOver ? 'match-over-panel' : 'round-over-panel'}
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4"
    >
      <div
        className={`w-full max-w-lg rounded-2xl border p-5 sm:p-6 shadow-[0_0_50px_rgba(15,23,42,0.95)] flex flex-col gap-5 ${theme.classes.panelBg} ${theme.classes.panelBorder}`}
      >
        {/* Overlay Title */}
        <div className="text-center flex flex-col gap-1 border-b border-slate-800 pb-4">
          <span
            className={`text-xs font-mono font-bold uppercase tracking-widest ${
              isMatchOver ? 'text-amber-300' : 'text-cyan-300'
            }`}
          >
            {isMatchOver
              ? 'Final Standings'
              : `Round ${gameState.round} of ${gameState.config.totalRounds}`}
          </span>
          <h2 className="text-2xl font-black tracking-tight text-slate-100">
            {isMatchOver ? 'Match Champion!' : 'Round Complete'}
          </h2>
        </div>

        {/* Ranked Scoreboard */}
        <div className="flex flex-col gap-2 max-h-[45vh] overflow-y-auto pr-0.5">
          {rankedRobots.map((robot, idx) => {
            const isWinner = winnerIds.has(robot.id);
            const iconDef = theme.botIcons[robot.iconId] ?? theme.botIcons.visor;

            return (
              <div
                key={robot.id}
                className={`flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 ${
                  isWinner
                    ? 'border-amber-400/70 bg-amber-500/15 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
                    : 'border-slate-800 bg-slate-950/70'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span
                    className={`w-7 text-xs font-mono font-black ${
                      isWinner ? 'text-amber-300' : 'text-slate-400'
                    }`}
                  >
                    #{idx + 1}
                  </span>

                  <div
                    style={{ backgroundColor: robot.color }}
                    className="h-8 w-8 shrink-0 rounded-lg flex items-center justify-center ring-1 ring-white/30"
                  >
                    <svg
                      viewBox={iconDef.viewBox}
                      aria-hidden="true"
                      className="w-5 h-5 text-slate-950"
                      fill="currentColor"
                    >
                      {iconDef.paths.map((d, pIdx) => (
                        <path key={`${robot.id}-icon-${pIdx}`} d={d} />
                      ))}
                    </svg>
                  </div>

                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className="font-bold text-sm text-slate-100 truncate">
                      {robot.name}
                    </span>
                    {isWinner && (
                      <svg
                        viewBox={crownIcon.viewBox}
                        aria-label={isMatchOver ? 'Champion' : 'Round Winner'}
                        className="w-4 h-4 shrink-0 text-amber-300"
                        fill="currentColor"
                      >
                        {crownIcon.paths.map((d, cIdx) => (
                          <path key={`crown-${cIdx}`} d={d} />
                        ))}
                      </svg>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 font-mono text-xs">
                  <span className="font-black text-cyan-300">
                    {robot.score} pts
                  </span>
                  <span className="text-slate-400">{robot.totalKos} KOs</span>
                </div>
              </div>
            );
          })}
        </div>

        {/* KO Highlights */}
        {koEvents.length > 0 && (
          <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              KO Highlights
            </span>
            <div className="flex flex-col gap-1">
              {koEvents.map((ev, idx) => {
                const victimName =
                  gameState.robots[ev.victimId]?.name ?? ev.victimId;
                const killerName = ev.killerId
                  ? (gameState.robots[ev.killerId]?.name ?? ev.killerId)
                  : null;
                const reasonLabel =
                  ev.reason === 'WALL_SLAM' ? 'Wall Slam' : 'Pit Fall';

                return (
                  <div
                    key={`ko-${ev.victimId}-${idx}`}
                    className="text-xs text-slate-300"
                  >
                    {killerName ? (
                      <>
                        <span className="font-bold text-amber-300">
                          {killerName}
                        </span>{' '}
                        eliminated{' '}
                        <span className="font-bold text-rose-300">
                          {victimName}
                        </span>{' '}
                        ({reasonLabel})
                      </>
                    ) : (
                      <>
                        <span className="font-bold text-rose-300">
                          {victimName}
                        </span>{' '}
                        fell ({reasonLabel})
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Host Action Buttons OR Waiting Badge */}
        {isHost ? (
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-1">
            {isRoundOver ? (
              <>
                <button
                  type="button"
                  data-testid="next-round-btn"
                  onClick={onStartNextRound}
                  className="flex-1 min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 px-4 py-2.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.35)] transition cursor-pointer touch-manipulation"
                >
                  Start Round {gameState.round + 1}
                </button>
                <button
                  type="button"
                  onClick={onReturnToLobby}
                  className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 transition cursor-pointer touch-manipulation"
                >
                  End to Lobby
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  data-testid="play-again-btn"
                  onClick={onPlayAgain}
                  className="flex-1 min-h-[48px] rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 px-4 py-2.5 text-sm font-black uppercase tracking-wider text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.35)] transition cursor-pointer touch-manipulation"
                >
                  Play Again
                </button>
                <button
                  type="button"
                  data-testid="back-to-lobby-btn"
                  onClick={onReturnToLobby}
                  className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-slate-200 transition cursor-pointer touch-manipulation"
                >
                  Back to Lobby
                </button>
              </>
            )}
          </div>
        ) : (
          <div className="rounded-xl border border-slate-700 bg-slate-950/75 px-4 py-3 text-center text-xs font-bold uppercase tracking-wider text-slate-300">
            Waiting for Host...
          </div>
        )}
      </div>
    </div>
  );
}
