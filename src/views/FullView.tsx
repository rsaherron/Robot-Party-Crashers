import { ArenaGrid } from '../components/ArenaGrid';
import { BotCustomizer } from '../components/BotCustomizer';
import { CommandQueue } from '../components/CommandQueue';
import { ConnectionBadge } from '../components/ConnectionBadge';
import { PrivacyHandoff } from '../components/PrivacyHandoff';
import { RoundOverlay } from '../components/RoundOverlay';
import { SEAT_IDS, previewFacing, type SeatId } from '../engine/simulate';
import { MAX_SEATS, type Command, type Direction } from '../engine/types';
import { useGameStore } from '../store/useGameStore';
import { getThemePack } from '../themes';

const DIRECTION_LABELS: Record<Direction, string> = {
  N: 'N ↑',
  E: 'E →',
  S: 'S ↓',
  W: 'W ←',
};

const DIRECTION_DEGREES: Record<Direction, number> = {
  N: 0,
  E: 90,
  S: 180,
  W: 270,
};

const COMMAND_LABELS: Record<Command, string> = {
  FORWARD: 'FORWARD',
  TURN_LEFT: 'TURN LEFT',
  TURN_RIGHT: 'TURN RIGHT',
  WAIT: 'WAIT',
};

function getSeatNumber(seatId: string): number {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? index + 1 : 1;
}

function getSeatBadge(seatId: string): string {
  const index = SEAT_IDS.indexOf(seatId as SeatId);
  return index !== -1 ? `P${index + 1}` : seatId.toUpperCase();
}

function clearUrlQueryParams(): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (url.search || url.hash) {
    window.history.replaceState({}, '', url.pathname);
  }
}

export function FullView() {
  const roomCode = useGameStore((s) => s.roomCode);
  const transport = useGameStore((s) => s.transport);
  const connectionStatus = useGameStore((s) => s.connectionStatus);
  const peerCount = useGameStore((s) => s.peerCount);
  const errorMessage = useGameStore((s) => s.errorMessage);
  const reclaimedNotice = useGameStore((s) => s.reclaimedNotice);
  const themeId = useGameStore((s) => s.themeId);
  const soundMuted = useGameStore((s) => s.soundMuted);
  const gameState = useGameStore((s) => s.gameState);
  const displayedState = useGameStore((s) => s.displayedState);
  const seats = useGameStore((s) => s.seats);
  const phase = useGameStore((s) => s.phase);
  const stateHash = useGameStore((s) => s.stateHash);
  const turnTimerEndsAt = useGameStore((s) => s.turnTimerEndsAt);
  const activeResolution = useGameStore((s) => s.activeResolution);
  const animatingStepIndex = useGameStore((s) => s.animatingStepIndex);
  const recentCallouts = useGameStore((s) => s.recentCallouts);
  const localOwnedSeatIds = useGameStore((s) => s.localOwnedSeatIds);
  const activeLocalSeatId = useGameStore((s) => s.activeLocalSeatId);
  const draftCommandsBySeat = useGameStore((s) => s.draftCommandsBySeat);
  const handoffTargetSeatId = useGameStore((s) => s.handoffTargetSeatId);

  const toggleSoundMuted = useGameStore((s) => s.toggleSoundMuted);
  const claimAdditionalLocalSeat = useGameStore(
    (s) => s.claimAdditionalLocalSeat,
  );
  const releaseLocalSeat = useGameStore((s) => s.releaseLocalSeat);
  const selectLocalSeat = useGameStore((s) => s.selectLocalSeat);
  const updateBotProfile = useGameStore((s) => s.updateBotProfile);
  const appendCommand = useGameStore((s) => s.appendCommand);
  const removeCommandAt = useGameStore((s) => s.removeCommandAt);
  const clearDraft = useGameStore((s) => s.clearDraft);
  const lockInActiveSeat = useGameStore((s) => s.lockInActiveSeat);
  const unlockActiveSeat = useGameStore((s) => s.unlockActiveSeat);
  const confirmPrivacyHandoff = useGameStore((s) => s.confirmPrivacyHandoff);
  const dismissReclaimedNotice = useGameStore(
    (s) => s.dismissReclaimedNotice,
  );
  const dismissError = useGameStore((s) => s.dismissError);
  const forceReconnect = useGameStore((s) => s.forceReconnect);
  const leaveRoom = useGameStore((s) => s.leaveRoom);

  const theme = getThemePack(themeId);

  const handleLeave = () => {
    clearUrlQueryParams();
    void leaveRoom();
  };

  const activeStepFrame =
    activeResolution && animatingStepIndex !== null
      ? activeResolution.frames[animatingStepIndex]
      : null;

  const totalActiveSeats = gameState.seatOrder.length;
  const canAddLocalPlayer =
    totalActiveSeats < MAX_SEATS &&
    (gameState.matchPhase === 'LOBBY' || phase === 'PLANNING');

  const handoffRobot = handoffTargetSeatId
    ? (gameState.robots[handoffTargetSeatId] ??
      displayedState.robots[handoffTargetSeatId])
    : undefined;

  const activeRobot = activeLocalSeatId
    ? (displayedState.robots[activeLocalSeatId] ??
      gameState.robots[activeLocalSeatId])
    : undefined;

  const activeRobotIcon = activeRobot
    ? (theme.botIcons[activeRobot.iconId] ?? theme.botIcons.visor)
    : null;

  const draftCommands = activeLocalSeatId
    ? (draftCommandsBySeat[activeLocalSeatId] ?? [])
    : [];

  const activeSeatLocked = activeLocalSeatId
    ? Boolean(seats[activeLocalSeatId]?.lockedIn)
    : false;

  const activeStepEvent =
    activeRobot && activeStepFrame
      ? activeStepFrame.events[activeRobot.id]
      : undefined;

  const predictedFacing = activeRobot
    ? previewFacing(activeRobot.facing, draftCommands)
    : null;

  const isRoundOrMatchOver =
    gameState.matchPhase === 'ROUND_OVER' ||
    gameState.matchPhase === 'MATCH_OVER';

  return (
    <div className="min-h-screen w-full overflow-x-hidden bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Bar */}
      <header className="border-b border-slate-800/90 bg-slate-950/95 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h1 className="text-lg sm:text-xl font-black tracking-tight text-white">
            Robot Party Crashers
          </h1>
          <span className="hidden sm:inline-flex rounded-full border border-slate-700 bg-slate-900 px-2.5 py-0.5 text-[11px] font-mono uppercase tracking-wider text-cyan-300">
            Full View
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <ConnectionBadge
            mode="full"
            roomCode={roomCode}
            transport={transport}
            status={connectionStatus}
            peerCount={peerCount}
            matchPhase={gameState.matchPhase}
            round={gameState.round}
            totalRounds={gameState.config.totalRounds}
            turn={gameState.turn}
            stateHash={stateHash}
            onReconnect={() => void forceReconnect()}
          />

          <button
            type="button"
            data-testid="sound-toggle"
            aria-pressed={!soundMuted}
            aria-label={soundMuted ? 'Unmute sound effects' : 'Mute sound effects'}
            onClick={toggleSoundMuted}
            className={`rounded-full border px-3 py-1.5 text-xs font-bold transition cursor-pointer touch-manipulation ${
              soundMuted
                ? 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
                : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
            }`}
          >
            {soundMuted ? 'SFX: Muted' : 'SFX: ON'}
          </button>

          <button
            type="button"
            onClick={handleLeave}
            className="rounded-full border border-slate-700 bg-slate-900 hover:bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-200 transition cursor-pointer touch-manipulation"
          >
            Leave
          </button>
        </div>
      </header>

      {/* Banners + Split Screen Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col gap-4">
        {reclaimedNotice && (
          <div
            data-testid="reclaimed-notice"
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-emerald-200"
          >
            <span>{reclaimedNotice}</span>
            <button
              type="button"
              onClick={dismissReclaimedNotice}
              aria-label="Dismiss reclaimed notice"
              className="shrink-0 rounded-lg border border-emerald-400/30 bg-slate-900/70 px-2.5 py-1 text-xs font-bold text-emerald-200 hover:bg-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-500/15 px-4 py-2.5 flex items-center justify-between gap-3 text-xs sm:text-sm font-semibold text-rose-200"
          >
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={dismissError}
              aria-label="Dismiss error"
              className="shrink-0 rounded-lg border border-rose-400/30 bg-slate-900/70 px-2.5 py-1 text-xs font-bold text-rose-200 hover:bg-slate-800 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Arena + Sync Hash + Roster */}
          <section className="lg:col-span-7 flex flex-col items-center gap-4">
            <ArenaGrid
              state={displayedState}
              themeId={themeId}
              activeStepFrame={activeStepFrame}
              animatingStepIndex={animatingStepIndex}
              highlightRobotIds={localOwnedSeatIds}
              callouts={recentCallouts}
            />

            <div className="w-full max-w-[540px] flex items-center justify-between px-2">
              <span className="text-xs font-medium text-slate-400">
                Deterministic State Hash
              </span>
              <span
                data-testid="sync-hash"
                className="font-mono text-xs font-bold text-slate-200"
              >
                #{stateHash}
              </span>
            </div>

            {/* Compact Arena Roster */}
            <div className="w-full max-w-[540px] rounded-2xl border border-slate-800 bg-slate-900/85 p-3.5 flex flex-col gap-2.5">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Arena Roster ({displayedState.seatOrder.length}/{MAX_SEATS})
                </h2>
                <span className="text-[11px] font-mono text-slate-500">
                  {gameState.matchPhase === 'LOBBY' ? 'LOBBY' : phase}
                </span>
              </div>

              {displayedState.seatOrder.length === 0 ? (
                <p className="text-xs text-slate-500 py-2">
                  No robots in the arena yet.
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {displayedState.seatOrder.map((seatId) => {
                    const robot = displayedState.robots[seatId];
                    if (!robot) return null;
                    const seatMeta = seats[seatId];
                    const isOnline = seatMeta ? seatMeta.connected : true;
                    const isReady = Boolean(seatMeta?.lockedIn);
                    const isLocal = localOwnedSeatIds.includes(seatId);
                    const iconDef =
                      theme.botIcons[robot.iconId] ?? theme.botIcons.visor;

                    return (
                      <div
                        key={seatId}
                        className={`rounded-xl border px-3 py-2 flex items-center justify-between gap-2 ${
                          isLocal
                            ? 'border-cyan-500/40 bg-slate-800/80'
                            : 'border-slate-800 bg-slate-950/70'
                        } ${!robot.alive ? 'opacity-70' : ''}`}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <div
                            style={{ backgroundColor: robot.color }}
                            className="shrink-0 h-7 w-7 rounded-lg flex items-center justify-center ring-1 ring-white/30"
                          >
                            <svg
                              viewBox={iconDef.viewBox}
                              aria-hidden="true"
                              className="w-4 h-4 text-slate-950"
                              fill="currentColor"
                            >
                              {iconDef.paths.map((d, idx) => (
                                <path key={`roster-${seatId}-${idx}`} d={d} />
                              ))}
                            </svg>
                          </div>

                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100 truncate">
                              <span className="font-mono text-slate-400">
                                {getSeatBadge(seatId)}
                              </span>
                              <span
                                className={`truncate ${
                                  !robot.alive
                                    ? 'line-through text-slate-400'
                                    : ''
                                }`}
                              >
                                {robot.name}
                              </span>
                              {isLocal && (
                                <span className="rounded bg-cyan-500/20 px-1 py-0.2 text-[9px] font-black uppercase text-cyan-300">
                                  You
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 text-[11px] font-mono text-slate-400">
                              <span>
                                ({robot.pos.x}, {robot.pos.y}) ·{' '}
                                {DIRECTION_LABELS[robot.facing]}
                              </span>
                              <span className="text-cyan-300 font-bold">
                                {robot.score} pts
                              </span>
                              <span className="text-amber-300">
                                {robot.totalKos} KOs
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="shrink-0 flex flex-col items-end gap-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              title={isOnline ? 'Online' : 'Offline'}
                              className={`h-2 w-2 rounded-full ${
                                isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                              }`}
                            />
                            {!robot.alive ? (
                              <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1.5 py-0.5 text-[10px] font-black text-rose-300">
                                KO
                              </span>
                            ) : isReady ? (
                              <span className="rounded-full bg-emerald-500/20 border border-emerald-500/40 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                                ✓
                              </span>
                            ) : (
                              <span className="text-[10px] font-mono text-slate-500">
                                ...
                              </span>
                            )}
                          </div>

                          {robot.alive && (
                            <div
                              aria-label={`HP ${robot.hp} of ${robot.maxHp}`}
                              className="flex items-center gap-0.5"
                            >
                              {Array.from(
                                { length: robot.maxHp },
                                (_, idx) => (
                                  <span
                                    key={`roster-hp-${seatId}-${idx}`}
                                    className={`h-1.5 w-1.5 rounded-full ${
                                      idx < robot.hp
                                        ? 'bg-emerald-400'
                                        : 'bg-slate-700'
                                    }`}
                                  />
                                ),
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Right Column: Pass-and-Play Seat Bar + Private Controls */}
          <section className="lg:col-span-5 flex flex-col gap-3.5">
            {/* Pass-and-Play Seat Bar */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3 flex flex-wrap items-center gap-2">
              {localOwnedSeatIds.map((seatId) => {
                const robot =
                  displayedState.robots[seatId] ?? gameState.robots[seatId];
                const isSelected =
                  activeLocalSeatId === seatId && handoffTargetSeatId === null;
                const isLocked = Boolean(seats[seatId]?.lockedIn);
                const isPlaying = gameState.matchPhase === 'PLAYING';
                const isKo = Boolean(robot && !robot.alive);
                const showRelease =
                  localOwnedSeatIds.length > 1 && phase === 'PLANNING';

                return (
                  <div
                    key={seatId}
                    className={`inline-flex items-center rounded-xl border transition ${
                      isSelected
                        ? 'border-white/70 bg-slate-800 shadow-sm'
                        : 'border-slate-700/80 bg-slate-950/70'
                    } ${isPlaying && isKo ? 'opacity-75' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={() => selectLocalSeat(seatId)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-100 cursor-pointer touch-manipulation"
                    >
                      <span
                        style={{
                          backgroundColor: robot?.color ?? '#94a3b8',
                        }}
                        className="inline-block h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
                      />
                      <span className="font-mono text-slate-300">
                        {getSeatBadge(seatId)}
                      </span>
                      <span
                        className={
                          isPlaying && isKo ? 'line-through text-slate-400' : ''
                        }
                      >
                        {robot?.name ?? seatId}
                      </span>

                      {isPlaying && robot && (
                        isKo ? (
                          <span className="rounded bg-rose-500/20 border border-rose-500/40 px-1 py-0.5 text-[9px] font-black uppercase text-rose-300">
                            KO
                          </span>
                        ) : (
                          <span className="rounded bg-emerald-500/15 border border-emerald-500/30 px-1 py-0.5 text-[9px] font-mono font-bold text-emerald-300">
                            {robot.hp}/{robot.maxHp}
                          </span>
                        )
                      )}

                      {isLocked && !isKo && (
                        <span className="text-emerald-400 font-black">✓</span>
                      )}
                    </button>

                    {showRelease && (
                      <button
                        type="button"
                        onClick={() => releaseLocalSeat(seatId)}
                        aria-label={`Release ${robot?.name ?? seatId}`}
                        className="mr-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-rose-950/60 hover:border-rose-500/50 px-2 py-1 text-[10px] font-bold text-slate-400 hover:text-rose-200 transition cursor-pointer touch-manipulation"
                      >
                        Release
                      </button>
                    )}
                  </div>
                );
              })}

              {canAddLocalPlayer && (
                <button
                  type="button"
                  data-testid="add-local-player"
                  onClick={claimAdditionalLocalSeat}
                  className="ml-auto rounded-xl border border-dashed border-cyan-500/50 bg-cyan-500/10 hover:bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-200 transition cursor-pointer touch-manipulation"
                >
                  + Add Local Player
                </button>
              )}
            </div>

            {/* Privacy Handoff OR Match Phase Controls OR Claim Prompt */}
            {handoffTargetSeatId &&
            handoffRobot &&
            gameState.matchPhase === 'PLAYING' ? (
              <PrivacyHandoff
                robot={handoffRobot}
                seatNumber={getSeatNumber(handoffTargetSeatId)}
                onConfirm={confirmPrivacyHandoff}
              />
            ) : localOwnedSeatIds.length === 0 ? (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 flex flex-col items-center text-center gap-4">
                <div className="flex flex-col gap-1">
                  <h2 className="text-lg font-black text-white">
                    No Robot Seat Claimed
                  </h2>
                  <p className="text-xs text-slate-400">
                    Claim an available robot seat to program your commands, or
                    reconnect if your seat is still loading.
                  </p>
                </div>

                <div className="w-full flex flex-col sm:flex-row gap-2.5">
                  <button
                    type="button"
                    onClick={claimAdditionalLocalSeat}
                    disabled={
                      (gameState.matchPhase !== 'LOBBY' &&
                        phase !== 'PLANNING') ||
                      totalActiveSeats >= MAX_SEATS
                    }
                    className="flex-1 min-h-[46px] rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-black text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
                  >
                    Claim Robot Seat
                  </button>
                  <button
                    type="button"
                    onClick={() => void forceReconnect()}
                    className="flex-1 min-h-[46px] rounded-xl border border-slate-700 bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs uppercase tracking-wider transition cursor-pointer touch-manipulation"
                  >
                    Reconnect
                  </button>
                </div>
              </div>
            ) : gameState.matchPhase === 'LOBBY' ? (
              <div className="flex flex-col gap-3">
                {activeRobot && activeLocalSeatId ? (
                  <BotCustomizer
                    robot={activeRobot}
                    themeId={themeId}
                    onChange={(patch) => updateBotProfile(activeRobot.id, patch)}
                  />
                ) : (
                  <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-5 text-center text-xs text-slate-400">
                    Choose one of your local seats above to customize your bot.
                  </div>
                )}

                <div
                  data-testid="lobby-waiting-card"
                  className="rounded-2xl border border-cyan-500/35 bg-cyan-950/25 px-4 py-3.5 text-center text-xs sm:text-sm font-semibold text-cyan-100"
                >
                  Lobby Open — Waiting for Host to start match (
                  {gameState.config.gridSize}×{gameState.config.gridSize},{' '}
                  {gameState.config.totalRounds} Rounds,{' '}
                  {gameState.config.registersPerTurn} Moves/Turn)
                </div>
              </div>
            ) : gameState.matchPhase === 'PLAYING' ? (
              activeRobot && activeLocalSeatId ? (
                !activeRobot.alive ? (
                  <div
                    data-testid="eliminated-banner"
                    className="rounded-2xl border border-rose-500/40 bg-gradient-to-b from-slate-900 to-rose-950/30 p-6 text-center flex flex-col items-center gap-3 shadow-xl"
                  >
                    <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-black uppercase tracking-wider text-rose-200">
                      Spectator Mode
                    </div>

                    <div className="flex items-center gap-2.5">
                      {activeRobotIcon && (
                        <div
                          style={{ backgroundColor: activeRobot.color }}
                          className="h-10 w-10 rounded-xl flex items-center justify-center ring-1 ring-white/30 opacity-85"
                        >
                          <svg
                            viewBox={activeRobotIcon.viewBox}
                            aria-hidden="true"
                            className="w-6 h-6 text-slate-950"
                            fill="currentColor"
                          >
                            {activeRobotIcon.paths.map((d, idx) => (
                              <path key={`ko-icon-${idx}`} d={d} />
                            ))}
                          </svg>
                        </div>
                      )}
                      <div className="text-left">
                        <h2 className="text-lg font-black text-white">
                          Knocked Out This Round!
                        </h2>
                        <p className="text-xs font-mono text-slate-300">
                          {getSeatBadge(activeRobot.id)} · {activeRobot.name}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 font-mono text-xs">
                      <span className="rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 font-bold text-cyan-300">
                        Score: {activeRobot.score} pts
                      </span>
                      <span className="rounded-lg border border-slate-700 bg-slate-950/80 px-3 py-1.5 font-bold text-amber-300">
                        KOs: {activeRobot.totalKos}
                      </span>
                    </div>

                    <p className="text-sm font-medium text-slate-200 max-w-xs">
                      Cheering from the sidelines — you respawn fresh in Round{' '}
                      {gameState.round + 1}!
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {/* Active Robot Orientation + Status Summary */}
                    <div
                      data-testid="orientation-indicator"
                      style={{ borderColor: activeRobot.color }}
                      className="rounded-2xl border-2 bg-slate-900/90 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          {activeRobotIcon && (
                            <div
                              style={{ backgroundColor: activeRobot.color }}
                              className="h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ring-1 ring-white/30"
                            >
                              <svg
                                viewBox={activeRobotIcon.viewBox}
                                aria-hidden="true"
                                className="w-4 h-4 text-slate-950"
                                fill="currentColor"
                              >
                                {activeRobotIcon.paths.map((d, idx) => (
                                  <path key={`active-icon-${idx}`} d={d} />
                                ))}
                              </svg>
                            </div>
                          )}
                          <span
                            style={{ backgroundColor: activeRobot.color }}
                            className="rounded-md px-1.5 py-0.5 text-xs font-black text-slate-950 shrink-0"
                          >
                            {getSeatBadge(activeRobot.id)}
                          </span>
                          <span className="text-base font-black text-white truncate">
                            {activeRobot.name}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <div
                            aria-label={`HP ${activeRobot.hp} of ${activeRobot.maxHp}`}
                            className="inline-flex items-center gap-1 rounded-full border border-slate-700 bg-slate-950/80 px-2 py-0.5"
                          >
                            {Array.from(
                              { length: activeRobot.maxHp },
                              (_, idx) => (
                                <span
                                  key={`hp-heart-${idx}`}
                                  className={
                                    idx < activeRobot.hp
                                      ? 'text-rose-400 leading-none'
                                      : 'text-slate-600 leading-none'
                                  }
                                >
                                  ♥
                                </span>
                              ),
                            )}
                            <span className="ml-0.5 font-mono font-bold text-slate-200">
                              {activeRobot.hp}/{activeRobot.maxHp}
                            </span>
                          </div>

                          <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 font-mono font-bold text-cyan-300">
                            {activeRobot.score} pts
                          </span>

                          <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono font-bold text-amber-300">
                            {activeRobot.totalKos} KOs
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
                          <span className="font-mono">
                            Pos: ({activeRobot.pos.x}, {activeRobot.pos.y})
                          </span>
                          <span className="font-semibold text-slate-200">
                            Facing: {DIRECTION_LABELS[activeRobot.facing]}
                          </span>
                        </div>

                        {predictedFacing && (
                          <div className="text-xs font-semibold text-cyan-300">
                            After Queue Preview:{' '}
                            {DIRECTION_LABELS[predictedFacing]}
                          </div>
                        )}
                      </div>

                      <div className="shrink-0 flex flex-col items-center justify-center rounded-xl border border-slate-700 bg-slate-950/90 px-3 py-2 min-w-[70px]">
                        <svg
                          viewBox="0 0 24 24"
                          aria-label={`Compass facing ${DIRECTION_LABELS[activeRobot.facing]}`}
                          style={{
                            transform: `rotate(${DIRECTION_DEGREES[activeRobot.facing]}deg)`,
                            color: activeRobot.color,
                          }}
                          className="w-7 h-7 transition-transform duration-300"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={3}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          <path d="M12 19V5" />
                          <path d="M5 12l7-7 7 7" />
                        </svg>
                        <span className="text-[11px] font-mono font-bold text-slate-200">
                          {DIRECTION_LABELS[activeRobot.facing]}
                        </span>
                      </div>
                    </div>

                    {/* Live Step Ticker during Resolution */}
                    {phase === 'RESOLVING' && animatingStepIndex !== null && (
                      <div className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 font-bold text-amber-200">
                          <span className="h-2 w-2 rounded-full bg-amber-400 animate-ping" />
                          <span>
                            Step {animatingStepIndex + 1} of{' '}
                            {gameState.config.registersPerTurn}
                          </span>
                          {activeStepEvent && (
                            <span className="font-mono text-white">
                              · {COMMAND_LABELS[activeStepEvent.command]}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          {activeStepEvent && activeStepEvent.wallSlamDamage > 0 && (
                            <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                              WALL SLAM -{activeStepEvent.wallSlamDamage}
                            </span>
                          )}
                          {activeStepEvent?.fellInPit && (
                            <span className="rounded bg-rose-700 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                              PIT FALL
                            </span>
                          )}
                          {activeStepEvent?.pushedBy && (
                            <span className="rounded bg-amber-500 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-slate-950">
                              SHOVED
                            </span>
                          )}
                          {activeStepEvent?.blocked && (
                            <span className="rounded bg-rose-600 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-white">
                              BLOCKED
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    <CommandQueue
                      commands={draftCommands}
                      registerCount={gameState.config.registersPerTurn}
                      lockedIn={activeSeatLocked}
                      phase={phase}
                      turnTimerEndsAt={turnTimerEndsAt}
                      robotName={activeRobot.name}
                      robotColor={activeRobot.color}
                      onAppend={appendCommand}
                      onRemoveAt={removeCommandAt}
                      onClear={clearDraft}
                      onLockIn={lockInActiveSeat}
                      onUnlock={unlockActiveSeat}
                    />
                  </div>
                )
              ) : (
                <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 text-center text-xs text-slate-400">
                  Choose one of your local seats above to enter commands.
                </div>
              )
            ) : (
              <div className="rounded-2xl border border-slate-800 bg-slate-900/85 p-6 text-center text-sm text-slate-300">
                {gameState.matchPhase === 'MATCH_OVER'
                  ? 'Match complete — Waiting for Host...'
                  : `Round ${gameState.round} complete — Waiting for Host...`}
              </div>
            )}
          </section>
        </div>
      </main>

      {isRoundOrMatchOver && (
        <RoundOverlay
          gameState={gameState}
          themeId={themeId}
          isHost={false}
        />
      )}
    </div>
  );
}
